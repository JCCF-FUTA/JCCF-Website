import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { resendUsage, sendNotification } from '@/lib/notify';
import { freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Step 4: one sendNotification. Resend first; Brevo when Resend is at a limit or fails three times.

let db: Awaited<ReturnType<typeof freshDb>>;
const realFetch = globalThis.fetch;
type Call = { service: 'resend' | 'brevo'; body: Record<string, unknown> };
let calls: Call[] = [];
/** What each service answers next (last one repeats). */
let resendAnswers: { status: number; body: unknown }[] = [];
let brevoAnswers: { status: number; body: unknown }[] = [];

before(async () => {
  db = await freshDb();
  (globalThis as { __testSupabase?: unknown }).__testSupabase = fakeSupabase(db);
  Object.assign(process.env, { RESEND_API_KEY: 're_test', RESEND_FROM: 'JCCF <alerts@example.com>', BREVO_API_KEY: 'brevo-test' });
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    // The daily limit check (Brevo's "left today"): not a send.
    if (u.endsWith('/v3/account')) return new Response(JSON.stringify({ plan: [{ creditsType: 'sendLimit', credits: 300 }] }), { status: 200 });
    const service = u.includes('resend.com') ? 'resend' : u.includes('brevo.com') ? 'brevo' : null;
    if (!service) throw new Error(`unexpected fetch ${u}`);
    calls.push({ service, body: JSON.parse(String(init?.body ?? '{}')) });
    const list = service === 'resend' ? resendAnswers : brevoAnswers;
    const a = list.length > 1 ? list.shift()! : list[0];
    return new Response(JSON.stringify(a.body), { status: a.status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
});
after(() => { globalThis.fetch = realFetch; });
beforeEach(async () => {
  calls = [];
  await db.exec(`delete from public.resend_usage; delete from public.notification_log; delete from public.send_budget;`);
});

const ok = { status: 200, body: { id: 'r1' } };
const brevoOk = { status: 201, body: { messageIds: ['<b1@brevo>'] } };
const note = { kind: 'alert:contact', to: ['exec@example.com'], subject: 'New contact message', text: 'Someone wrote.' };
const logRows = async () => (await db.query<{ kind: string; provider: string | null; status: string }>(`select kind, provider, status from public.notification_log order by id`)).rows;

test('Resend works: sent by Resend, counted, logged', async () => {
  resendAnswers = [ok];
  const r = await sendNotification(note, { retryDelayMs: 1 });
  assert.deepEqual(r, { ok: true, provider: 'resend' });
  assert.deepEqual(calls.map((c) => c.service), ['resend']);
  assert.equal((await resendUsage()).today, 1);
  assert.deepEqual(await logRows(), [{ kind: 'alert:contact', provider: 'resend', status: 'sent' }]);
});

test('an unresolved tag is blocked before Resend or Brevo and logs only the recipient ID', async () => {
  resendAnswers = [ok];
  brevoAnswers = [brevoOk];
  const result = await sendNotification({
    ...note,
    text: 'Hello {{missing_tag}}.',
    recipientIds: ['contact-test-1'],
  }, { retryDelayMs: 1 });
  assert.equal(result.ok, false);
  assert.match(result.error ?? '', /{{missing_tag}}/);
  assert.match(result.error ?? '', /contact-test-1/);
  assert.doesNotMatch(result.error ?? '', /exec@example\.com/);
  assert.deepEqual(calls, []);
  assert.deepEqual(await logRows(), [{ kind: 'alert:contact', provider: null, status: 'failed' }]);
});

test('spaced and params tags are both blocked before either provider', async () => {
  resendAnswers = [ok];
  brevoAnswers = [brevoOk];
  const result = await sendNotification({
    ...note,
    subject: 'Hello { {missing} }',
    text: 'Unfilled: {{params.bad}}.',
  }, { retryDelayMs: 1 });
  assert.equal(result.ok, false);
  assert.match(result.error ?? '', /missing/);
  assert.match(result.error ?? '', /params\.bad/);
  assert.deepEqual(calls, []);
});

test('Resend at its daily limit: Brevo sends it, it counts against the allowance, and Resend is skipped after', async () => {
  resendAnswers = [{ status: 429, body: { name: 'daily_quota_exceeded', message: 'You have reached your daily email sending quota.', statusCode: 429 } }];
  brevoAnswers = [brevoOk];
  const r = await sendNotification(note, { retryDelayMs: 1 });
  assert.deepEqual(r, { ok: true, provider: 'brevo' });
  assert.deepEqual(calls.map((c) => c.service), ['resend', 'brevo'], 'a limit is not retried');
  const sent = (await db.query<{ sent: number }>(`select sent from public.send_budget`)).rows[0];
  assert.equal(sent.sent, 1, 'the Brevo copy uses the daily allowance');
  assert.equal((await resendUsage()).full, true);

  calls = [];
  const again = await sendNotification(note, { retryDelayMs: 1 });
  assert.equal(again.provider, 'brevo');
  assert.deepEqual(calls.map((c) => c.service), ['brevo'], 'Resend is not tried again today');
  assert.deepEqual((await logRows()).map((l) => l.provider), ['brevo', 'brevo']);
});

test('Resend over 100 today by our own count: straight to Brevo', async () => {
  await db.exec(`insert into public.resend_usage (day, sent) values ((now() at time zone 'UTC')::date, 100)`);
  resendAnswers = [ok];
  brevoAnswers = [brevoOk];
  const r = await sendNotification(note, { retryDelayMs: 1 });
  assert.equal(r.provider, 'brevo');
  assert.deepEqual(calls.map((c) => c.service), ['brevo']);
});

test('Resend fails three times, then Brevo; reply-to is kept', async () => {
  resendAnswers = [{ status: 500, body: { name: 'internal_server_error', message: 'x', statusCode: 500 } }];
  brevoAnswers = [brevoOk];
  const r = await sendNotification({ ...note, replyTo: 'sender@example.com' }, { retryDelayMs: 1 });
  assert.equal(r.provider, 'brevo');
  assert.deepEqual(calls.map((c) => c.service), ['resend', 'resend', 'resend', 'brevo']);
  assert.deepEqual(calls[3].body.replyTo, { email: 'sender@example.com' });
});

test('both fail: nothing sent, logged as failed, the allowance given back', async () => {
  resendAnswers = [{ status: 500, body: { name: 'internal_server_error', message: 'x', statusCode: 500 } }];
  brevoAnswers = [{ status: 400, body: { message: 'bad' } }];
  const r = await sendNotification(note, { retryDelayMs: 1 });
  assert.equal(r.ok, false);
  assert.deepEqual(await logRows(), [{ kind: 'alert:contact', provider: null, status: 'failed' }]);
  const sent = (await db.query<{ sent: number }>(`select sent from public.send_budget`)).rows[0];
  assert.equal(sent?.sent ?? 0, 0);
});

test('the log holds no address, subject or text', async () => {
  const cols = (await db.query<{ column_name: string }>(`select column_name from information_schema.columns where table_name = 'notification_log'`)).rows.map((r) => r.column_name).sort();
  assert.deepEqual(cols, ['created_at', 'id', 'kind', 'provider', 'status']);
});
