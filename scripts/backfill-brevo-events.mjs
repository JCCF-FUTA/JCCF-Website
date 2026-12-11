/**
 * npm run backfill:brevo → fetches newsletter events from Brevo (delivered, views, clicks, bounces) and
 * applies the ones the webhook missed. Dry run by default: it prints what it would add and changes nothing.
 * npm run backfill:brevo -- --apply → writes them.
 *
 * Why: Brevo only posts an event to the webhook once. Anything that happened while the webhook was
 * missing or wrong (no token, bare domain, migration not in) never reaches the database by itself, so
 * those campaigns show 0 views and 0 clicks. Brevo keeps the events for up to 90 days; this reads them
 * from its API (GET /v3/smtp/statistics/events) and records each one exactly like the webhook does
 * (public.newsletter_record_event, migration 0005). Safe to run again: an event already stored (same
 * message, event, second and link) is skipped by the database.
 *
 * Options: --days=N (1–90, default 90).
 * Not backfilled: "unsubscribed". People unsubscribe with the link in the footer, which the site handles.
 * Test sends are stored but never counted against a campaign, the same as in the webhook.
 *
 * Needs BREVO_API_KEY, NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY),
 * from .env.local. Prints counts only, never email addresses.
 */
import { createClient } from '@supabase/supabase-js';

const APPLY = process.argv.includes('--apply');
const daysArg = Number(process.argv.find((a) => a.startsWith('--days='))?.split('=')[1] ?? 90);
const DAYS = Number.isInteger(daysArg) && daysArg >= 1 && daysArg <= 90 ? daysArg : 90;

/** Brevo's API names → the webhook's names, which the database function and the dashboard use. */
const EVENTS = {
  requests: 'request',
  delivered: 'delivered',
  opened: 'opened',
  loadedByProxy: 'proxy_open',
  clicks: 'click',
  hardBounces: 'hard_bounce',
  softBounces: 'soft_bounce',
  invalid: 'invalid_email',
  deferred: 'deferred',
  blocked: 'blocked',
  spam: 'spam',
  error: 'error',
};
const CAMPAIGN_TAG = /^campaign:([0-9a-f-]{36})$/i;
const PAGE = 2500;

const key = process.env.BREVO_API_KEY;
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!key || !url || !secret) {
  console.error('Needs BREVO_API_KEY, NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local.');
  process.exit(1);
}
const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One page of one event type, waiting out Brevo's rate limit when it asks. */
async function page(event, offset) {
  for (let attempt = 1; attempt <= 8; attempt++) {
    const res = await fetch(`https://api.brevo.com/v3/smtp/statistics/events?days=${DAYS}&event=${event}&limit=${PAGE}&offset=${offset}&sort=asc`, {
      headers: { 'api-key': key, accept: 'application/json' },
      signal: AbortSignal.timeout(60_000),
    });
    if (res.status === 429) {
      const wait = Number(res.headers.get('x-sib-ratelimit-reset') ?? res.headers.get('retry-after'));
      await sleep((Number.isFinite(wait) && wait > 0 ? Math.min(wait, 60) : 10) * 1000 + 500);
      continue;
    }
    if (!res.ok) throw new Error(`Brevo said ${res.status} for ${event}: ${(await res.text()).slice(0, 200)}`);
    return (await res.json()).events ?? [];
  }
  throw new Error(`Brevo kept refusing (rate limit) for ${event}. Try again in a few minutes.`);
}

/** Brevo's API gives tags as one comma-joined string ("campaign:…,test"); sometimes as JSON. */
function tagsOf(tag) {
  if (typeof tag !== 'string' || !tag) return [];
  try {
    const parsed = JSON.parse(tag);
    if (Array.isArray(parsed)) return parsed.filter((t) => typeof t === 'string');
  } catch { /* plain text */ }
  return tag.split(',').map((t) => t.trim()).filter(Boolean);
}

async function all(q) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q().range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

const bare = (mid) => String(mid ?? '').trim().replace(/^<|>$/g, '');
/** Whole seconds, like the webhook's ts_event, so the same event from both sources is stored once. */
const second = (date) => new Date(Math.floor(new Date(date).getTime() / 1000) * 1000).toISOString();

console.log(`${APPLY ? 'Applying' : 'Dry run (nothing is changed)'}: Brevo events from the last ${DAYS} days.\n`);

// What's already in the database.
const recipients = new Set((await all(() => db.from('campaign_recipients').select('brevo_message_id').not('brevo_message_id', 'is', null))).map((r) => bare(r.brevo_message_id)));
const stored = new Set((await all(() => db.from('email_events').select('brevo_message_id, event, occurred_at, link'))).map((e) => `${bare(e.brevo_message_id)}|${e.event}|${new Date(e.occurred_at).toISOString()}|${e.link ?? ''}`));

const rows = [];
for (const [apiName, event] of Object.entries(EVENTS)) {
  for (let offset = 0; ; offset += PAGE) {
    const got = await page(apiName, offset);
    for (const e of got) rows.push({ ...e, _event: event });
    if (got.length < PAGE) break;
  }
}
rows.sort((a, b) => new Date(a.date) - new Date(b.date));

const tally = {};
const count = (event, k) => { tally[event] ??= { 'in Brevo': 0, 'already stored': 0, 'to add': 0, 'not one of our newsletters': 0, test: 0, added: 0 }; tally[event][k]++; };
let failed = 0;
for (const e of rows) {
  const event = e._event;
  const mid = bare(e.messageId);
  const at = second(e.date);
  const link = typeof e.link === 'string' && e.link ? e.link.slice(0, 2000) : null;
  const tags = tagsOf(e.tag);
  const isTest = tags.includes('test');
  const campaign = isTest ? null : tags.map((t) => CAMPAIGN_TAG.exec(t)?.[1]).find(Boolean) ?? null;
  count(event, 'in Brevo');
  if (stored.has(`${mid}|${event}|${at}|${link ?? ''}`)) { count(event, 'already stored'); continue; }
  if (isTest) count(event, 'test');
  else if (!recipients.has(mid) && !campaign) { count(event, 'not one of our newsletters'); continue; }
  count(event, 'to add');
  if (!APPLY) continue;
  const { data, error } = await db.rpc('newsletter_record_event', {
    p_message_id: mid,
    p_email: typeof e.email === 'string' ? e.email.toLowerCase().slice(0, 254) : null,
    p_campaign: campaign,
    p_event: event,
    p_link: link,
    p_reason: typeof e.reason === 'string' ? e.reason.slice(0, 500) : null,
    p_at: at,
    p_payload: { source: 'brevo-api-backfill', event: e.event, date: e.date, 'message-id': e.messageId, tag: e.tag ?? null, link },
  });
  if (error) { failed++; if (failed <= 3) console.error(`Couldn’t store a ${event} event: ${error.message}`); continue; }
  if (data !== 'duplicate') count(event, 'added');
}

console.table(tally);
if (!APPLY) {
  console.log('\nNothing was changed. To add these, run: npm run backfill:brevo -- --apply');
} else {
  console.log(failed ? `\n${failed} events couldn’t be stored (see above). Run it again to retry them.` : '\nDone. Open Backoffice → Newsletters to see the views and clicks.');
  const { data } = await db.from('campaign_stats').select('sent, delivered, views, clicks');
  if (data) console.table(data);
}
