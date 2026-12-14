import assert from 'node:assert/strict';
import { after as afterAll, before, beforeEach, test } from 'node:test';
import { POST } from '@/app/api/contact/route';
import { addressesFor, categoryFromTopic, isOverdue } from '@/lib/contact/categories';
import { senderConfirmation, staffAlert, type ContactMessage } from '@/lib/contact/emails';
import { afterTasks, as, deniedAs, freshDb, makeExecutive } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// The contact form (migration 0008, POST /api/contact, the emails): categories, privacy and permanence.

let db: Awaited<ReturnType<typeof freshDb>>;
let exec: string;
const g = globalThis as { __testSupabase?: unknown };
before(async () => {
  db = await freshDb();
  exec = await makeExecutive(db);
  g.__testSupabase = fakeSupabase(db);
});
afterAll(() => { delete g.__testSupabase; });

let ipCounter = 0;
const send = (body: Record<string, unknown>, ip = `10.0.0.${++ipCounter}`) =>
  POST(new Request('http://localhost/api/contact', { method: 'POST', headers: { 'x-forwarded-for': ip }, body: JSON.stringify(body) }));
const base = { name: 'Ada Obi', email: 'ada@example.com', subject: 'Hello', message: 'A message long enough.' };

/** Everything written to the console while `work` runs. */
async function consoleDuring(work: () => Promise<unknown>) {
  const out: string[] = [];
  const orig = { log: console.log, info: console.info, warn: console.warn, error: console.error };
  for (const k of Object.keys(orig) as (keyof typeof orig)[]) console[k] = (...a: unknown[]) => { out.push(a.map(String).join(' ')); };
  try { await work(); await afterTasks(); } finally { Object.assign(console, orig); }
  return out.join('\n');
}

beforeEach(async () => { await db.exec('delete from public.contact_message_notes; delete from public.contact_messages where category <> \'counselling\';'); });

test('a general message is saved with its category; collaborations keep the organisation, counselling the reply method', async () => {
  assert.equal((await send({ ...base, category: 'general', organisation: 'Ignored Ltd', reachBy: 'phone' })).status, 200);
  assert.equal((await send({ ...base, email: 'b@example.com', category: 'collaborations', organisation: 'Bible Society' })).status, 200);
  assert.equal((await send({ ...base, email: 'c@example.com', category: 'counselling', reachBy: 'whatsapp', phone: '+234 801 234 5678', organisation: 'x' })).status, 200);
  const { rows } = await db.query<Record<string, string | null>>('select category, email, contact, organisation, reach_by, phone, ip_hash from public.contact_messages order by id');
  const by = (c: string) => rows.find((r) => r.category === c)!;
  assert.deepEqual([by('general').organisation, by('general').reach_by], [null, null]);
  assert.equal(by('collaborations').organisation, 'Bible Society');
  assert.deepEqual([by('counselling').reach_by, by('counselling').organisation, by('counselling').phone], ['whatsapp', null, '+234 801 234 5678']);
  assert.equal(by('general').contact, 'ada@example.com');
  for (const r of rows) assert.match(r.ip_hash ?? '', /^[0-9a-f]{64}$/); // a keyed hash, never the IP
});

test('validation: email required, counselling needs a reply method, phone needed to be called back', async () => {
  const bad = async (body: Record<string, unknown>) => (await (await send(body)).json()) as { ok: boolean; fields?: Record<string, string> };
  assert.ok((await bad({ ...base, email: 'not-an-email' })).fields?.email);
  assert.ok((await bad({ ...base, message: 'hi' })).fields?.message);
  assert.ok((await bad({ ...base, category: 'counselling' })).fields?.reachBy);
  assert.ok((await bad({ ...base, category: 'counselling', reachBy: 'phone' })).fields?.phone);
  assert.ok((await bad({ ...base, phone: 'call me' })).fields?.phone);
  const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.contact_messages where category <> 'counselling'`);
  assert.equal(rows[0].n, 0);
});

test('rate limit: a fourth message from the same address within ten minutes is refused', async () => {
  for (let i = 0; i < 3; i++) assert.equal((await send({ ...base, email: `r${i}@example.com` }, '10.9.9.9')).status, 200);
  const res = await send({ ...base, email: 'r4@example.com' }, '10.9.9.9');
  assert.equal(res.status, 429);
  assert.equal((await send({ ...base, email: 'r5@example.com' }, '10.9.9.10')).status, 200);
});

test('nothing a sender wrote reaches the server logs', async () => {
  const secret = 'My very private struggle 7f3a';
  const logs = await consoleDuring(async () => {
    await send({ ...base, name: 'Zainab Secretname', email: 'zainab.secret@example.com', phone: '08011112222', category: 'counselling', reachBy: 'phone', message: secret });
    await send({ ...base, name: 'Zainab Secretname', email: 'zainab.secret@example.com', message: secret });
  });
  for (const s of [secret, 'Secretname', 'zainab.secret', '08011112222']) assert.ok(!logs.includes(s), s);
});

test('RLS: anon gets nothing; executives read and change inbox state only; nobody signed in can delete', async () => {
  await db.exec(`insert into public.contact_messages (name, contact, email, subject, message, category) values ('P', 'p@example.com', 'p@example.com', 'S', 'Text', 'general')`);
  assert.match(await deniedAs(db, 'anon', 'select * from public.contact_messages') ?? 'allowed', /permission denied/);
  assert.match(await deniedAs(db, 'anon', `insert into public.contact_messages (name, contact, message) values ('x','x','x')`) ?? 'allowed', /permission denied/);
  const outsider = crypto.randomUUID();
  const seen = (user: string) => as(db, 'authenticated', (tx) => tx.query<{ n: number }>('select count(*)::int as n from public.contact_messages'), user);
  assert.equal((await seen(outsider)).rows[0].n, 0);
  assert.ok((await seen(exec)).rows[0].n >= 1);
  await as(db, 'authenticated', (tx) => tx.query(`update public.contact_messages set read_at = now(), archived_at = now()`), exec);
  const denied = async (sql: string) => {
    try { await as(db, 'authenticated', (tx) => tx.query(sql), exec); return null; } catch (e) { return (e as Error).message; }
  };
  assert.match(await denied(`update public.contact_messages set message = 'changed'`) ?? 'allowed', /permission denied/);
  assert.match(await denied(`update public.contact_messages set category = 'others'`) ?? 'allowed', /permission denied/);
  assert.match(await denied('delete from public.contact_messages') ?? 'allowed', /permission denied/);
});

test('counselling messages are permanent: not even the server key can delete or re-label them', async () => {
  const { rows } = await db.query<{ id: number }>(`insert into public.contact_messages (name, contact, email, subject, message, category, reach_by) values ('C', 'c@example.com', 'c@example.com', 'S', 'Private', 'counselling', 'email') returning id`);
  const id = rows[0].id;
  await assert.rejects(db.query('delete from public.contact_messages where id = $1', [id]), /kept permanently/);
  await assert.rejects(db.query(`update public.contact_messages set category = 'general' where id = $1`, [id]), /can't be moved/);
  // Attending to it is allowed (and reopening), with who did it
  await as(db, 'authenticated', (tx) => tx.query(`update public.contact_messages set attended_at = now(), attended_by = 'exec@example.com' where id = $1`, [id]), exec);
  await as(db, 'authenticated', (tx) => tx.query(`update public.contact_messages set attended_at = null, attended_by = null where id = $1`, [id]), exec);
});

test('notes: executives add and read them; nobody can delete or edit them; anon sees nothing', async () => {
  const { rows } = await db.query<{ id: number }>(`select id from public.contact_messages where category = 'counselling' limit 1`);
  const id = rows[0]?.id ?? (await db.query<{ id: number }>(`insert into public.contact_messages (name, contact, message, category) values ('N','n','m','counselling') returning id`)).rows[0].id;
  await as(db, 'authenticated', (tx) => tx.query(`insert into public.contact_message_notes (message_id, body, author) values ($1, 'Called her', 'exec@example.com')`, [id]), exec);
  const read = await as(db, 'authenticated', (tx) => tx.query<{ body: string }>('select body from public.contact_message_notes'), exec);
  assert.equal(read.rows[0].body, 'Called her');
  assert.match(await deniedAs(db, 'anon', 'select * from public.contact_message_notes') ?? 'allowed', /permission denied/);
  for (const sql of ['delete from public.contact_message_notes', `update public.contact_message_notes set body = 'x'`]) {
    try { await as(db, 'authenticated', (tx) => tx.query(sql), exec); assert.fail(sql); } catch (e) { assert.match((e as Error).message, /permission denied/, sql); }
  }
  const outsider = crypto.randomUUID();
  await assert.rejects(as(db, 'authenticated', (tx) => tx.query(`insert into public.contact_message_notes (message_id, body, author) values ($1, 'x', 'x')`, [id]), outsider), /row-level security/);
});

const msg = (over: Partial<ContactMessage>): ContactMessage => ({
  id: 42, category: 'general', name: 'Ada Obi', email: 'ada@example.com', phone: '08012345678', organisation: null, reachBy: null,
  subject: 'About the retreat', message: 'The full message text.', ...over,
});

test('alerts for counselling and reports carry the sender’s name only, with no Reply-To', () => {
  for (const category of ['counselling', 'report'] as const) {
    const e = staffAlert(msg({ category, reachBy: 'phone' }), 'https://www.jccffuta.org');
    const all = `${e.subject}\n${e.text}\n${e.html ?? ''}`;
    for (const leak of ['The full message text', 'ada@example.com', '08012345678', 'About the retreat']) assert.ok(!all.includes(leak), `${category}: ${leak}`);
    assert.equal(e.replyTo, undefined);
    assert.match(e.text, /https:\/\/www\.jccffuta\.org\/backoffice\/messages\/42/);
  }
  assert.equal(staffAlert(msg({ category: 'counselling' }), 'https://x').subject, 'New counselling request from Ada Obi');
  assert.equal(staffAlert(msg({ category: 'report' }), 'https://x').subject, 'New report from Ada Obi');
  assert.equal(staffAlert(msg({ category: 'counselling' }), 'https://x').text.split('\n')[0], 'Ada Obi has sent a counselling request. Open the admin to read it and reach out.');
});

test('alerts for other categories carry the whole message and reply to the sender; subjects stay on one line', () => {
  for (const category of ['general', 'programmes', 'collaborations', 'others'] as const) {
    const e = staffAlert(msg({ category, organisation: category === 'collaborations' ? 'Bible Society' : null }), 'https://x');
    assert.ok(e.text.includes('The full message text.'));
    assert.equal(e.replyTo, 'ada@example.com');
  }
  assert.doesNotMatch(staffAlert(msg({ subject: 'Hi\r\nBcc: evil@example.com' }), 'https://x').subject, /[\r\n]/);
  assert.doesNotMatch(staffAlert(msg({ category: 'counselling', name: 'Ada\nBcc: x' }), 'https://x').subject, /[\r\n]/);
});

test('confirmations never repeat the message; counselling names the chosen way to reach them', () => {
  for (const category of ['general', 'programmes', 'collaborations', 'report', 'counselling', 'others'] as const) {
    const e = senderConfirmation(msg({ category, reachBy: 'whatsapp' }));
    for (const leak of ['The full message text', 'About the retreat']) assert.ok(!`${e.text}${e.html}`.includes(leak), `${category}: ${leak}`);
  }
  const c = senderConfirmation(msg({ category: 'counselling', reachBy: 'whatsapp' }));
  assert.equal(c.text, 'Dear friend, thank you for reaching out. Your message has reached the JCCF FUTA executives, and one of us will contact you by WhatsApp soon. You’re not alone.\n\nJCCF FUTA Household\n');
  assert.match(senderConfirmation(msg({ category: 'general' })).text, /^Dear friend, thanks for writing to JCCF FUTA\. We’ve received your message and will get back to you soon\./);
  assert.ok(!senderConfirmation(msg({ name: '<script>x</script>' })).html!.includes('<script>'));
});

test('routing, link presets and the overdue rule', () => {
  const env = { info: 'info@example.org', pro: 'pro@example.org' };
  assert.deepEqual(addressesFor('programmes', env), ['pro@example.org', 'info@example.org']);
  assert.deepEqual(addressesFor('collaborations', env), ['pro@example.org', 'info@example.org']);
  for (const c of ['general', 'report', 'counselling', 'others'] as const) assert.deepEqual(addressesFor(c, env), ['info@example.org']);
  assert.deepEqual(addressesFor('programmes', { info: 'same@example.org', pro: 'SAME@example.org' }), ['same@example.org']);
  assert.deepEqual(addressesFor('general', {}), []);
  assert.equal(categoryFromTopic('collaborations'), 'collaborations');
  assert.equal(categoryFromTopic('Partnership'), 'collaborations');
  assert.equal(categoryFromTopic('counseling'), 'counselling');
  assert.equal(categoryFromTopic('nonsense'), null);
  const now = Date.parse('2026-12-09T12:00:00Z');
  assert.equal(isOverdue('2026-12-01T12:00:00Z', null, now), true);
  assert.equal(isOverdue('2026-12-03T12:00:00Z', null, now), false);
  assert.equal(isOverdue('2026-12-01T12:00:00Z', '2026-12-02T00:00:00Z', now), false);
});
