import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import { removeFromBrevoList } from '@/lib/brevo';
import { markContactUnsubscribed } from '@/lib/contacts/unsubscribe';
import { supabaseAdmin } from '@/lib/supabase/admin';

/**
 * Brevo transactional webhook (NEWSLETTER-TOOL.md §6): delivered, opened, click, bounces, spam,
 * unsubscribed, blocked, error. Set in Brevo → Transactional → Settings → Webhook as
 *   https://jccffuta.org/api/webhooks/brevo?token=<BREVO_WEBHOOK_SECRET>
 * Each event is logged once (Brevo may repeat a post) and applied to the recipient's row in the database.
 */
export const dynamic = 'force-dynamic';

const CAMPAIGN_TAG = /^campaign:([0-9a-f-]{36})$/i;
const MAX_BODY = 1_000_000;

function tokenOk(given: string | null) {
  const secret = process.env.BREVO_WEBHOOK_SECRET;
  if (!secret || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Brevo sends `tags` as an array on most events, and `tag` as a (JSON) string on a few. */
function tagsOf(e: Record<string, unknown>): string[] {
  const out: string[] = [];
  if (Array.isArray(e.tags)) out.push(...e.tags.filter((t): t is string => typeof t === 'string'));
  if (typeof e.tag === 'string' && e.tag) {
    try {
      const parsed = JSON.parse(e.tag);
      if (Array.isArray(parsed)) out.push(...parsed.filter((t): t is string => typeof t === 'string'));
      else out.push(e.tag);
    } catch { out.push(e.tag); }
  }
  return out;
}

/** When it happened: ts_event (UTC seconds), else ts_epoch (ms or s), else ts, else now. */
function occurredAt(e: Record<string, unknown>): string {
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : 0);
  const s = n(e.ts_event) || n(e.ts) || (n(e.ts_epoch) > 1e12 ? n(e.ts_epoch) / 1000 : n(e.ts_epoch));
  return new Date(s ? s * 1000 : Date.now()).toISOString();
}

const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : null);

export async function POST(req: Request) {
  if (!process.env.BREVO_WEBHOOK_SECRET) return new Response('Webhook secret not set', { status: 503 });
  if (!tokenOk(new URL(req.url).searchParams.get('token'))) return new Response('Unauthorized', { status: 401 });
  const db = supabaseAdmin();
  if (!db) return new Response('Database not connected', { status: 503 });

  const raw = await req.text();
  if (raw.length > MAX_BODY) return new Response('Too large', { status: 413 });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return new Response('Bad JSON', { status: 400 }); }
  const events = (Array.isArray(body) ? body : [body]).filter((e): e is Record<string, unknown> => !!e && typeof e === 'object');

  for (const e of events) {
    const event = str(e.event, 40);
    if (!event) continue;
    const tags = tagsOf(e);
    // Test sends aren't recipients: never match them to a real person by address.
    const campaign = tags.includes('test') ? null : tags.map((t) => CAMPAIGN_TAG.exec(t)?.[1]).find(Boolean) ?? null;
    const email = str(e.email, 254)?.toLowerCase() ?? null;
    const { data, error } = await db.rpc('newsletter_record_event', {
      p_message_id: str(e['message-id'], 300),
      p_email: email,
      p_campaign: campaign,
      p_event: event,
      p_link: str(e.link),
      p_reason: str(e.reason, 500),
      p_at: occurredAt(e),
      p_payload: e,
    });
    // A database problem: let Brevo retry the post later.
    if (error) {
      console.error('[brevo webhook]', error.message);
      return new Response('Not stored', { status: 500 });
    }
    if (data === 'unsubscribed' && email) {
      await removeFromBrevoList(email);
      await markContactUnsubscribed(db, email);
    }
  }
  return Response.json({ ok: true });
}
