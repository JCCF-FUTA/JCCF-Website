import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { listBySlug, loadContext, loadMembers, type ListContext } from '@/lib/lists/data';
import { addEntry, changeEntries } from '@/lib/lists/members';
import { freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// “Change selected”: one change (session, fellowship, position, current/past) on many entries, each checked
// against the list's seat rule. Nobody is ever replaced; a taken seat is skipped and named.

let db: Awaited<ReturnType<typeof freshDb>>;
let sb: ReturnType<typeof fakeSupabase>;
let ctx: ListContext;
const ACTOR = 'exec@example.com';
const session = (n: number) => ctx.sessions.find((s) => s.generation_number === n)!.id;
const listId = (slug: string) => listBySlug(ctx, slug)!.id;
let F: string[] = [];

async function add(slug: string, name: string, input: Parameters<typeof addEntry>[5]) {
  const r = await addEntry(sb, ctx, ACTOR, slug, { person: { full_name: name } }, input);
  assert.equal(r.ok, true, JSON.stringify(r));
  return (r as { memberId: string }).memberId;
}
const members = async (slug: string) => loadMembers(sb, ctx, listId(slug));

before(async () => {
  db = await freshDb();
  sb = fakeSupabase(db);
  await db.exec(`insert into sessions (generation_number, start_year, end_year, is_current) values (27, 2024, 2025, false), (28, 2025, 2026, false), (29, 2026, 2027, true)`);
  ctx = await loadContext(sb);
  F = ctx.fellowships.slice(0, 3).map((f) => f.id);
  assert.equal(F.length, 3);
});

test('a whole committee moves to another session in one go', async () => {
  const ids = [
    await add('committee-of-presidents', 'Ada One', { sessionId: session(27), fellowshipId: F[0] }),
    await add('committee-of-presidents', 'Bola Two', { sessionId: session(27), fellowshipId: F[1] }),
    await add('committee-of-presidents', 'Chi Three', { sessionId: session(27), fellowshipId: F[2] }),
  ];
  const r = await changeEntries(sb, ctx, ACTOR, ids, { sessionId: session(28) });
  assert.deepEqual(r, { changed: 3, unchanged: 0, skipped: [] });
  const now = (await members('committee-of-presidents')).filter((m) => ids.includes(m.id));
  assert.ok(now.every((m) => m.sessionId === session(28) && m.session === '2025/2026'), JSON.stringify(now.map((m) => m.session)));
  // Each move is in the change history.
  const h = await db.query<{ n: number }>(`select count(*)::int as n from audit_log where action = 'changed' and summary like 'Changed % on Committee of Presidents%'`);
  assert.equal(h.rows[0].n, 3);

  // The same change again: nothing to do.
  assert.deepEqual(await changeEntries(sb, ctx, ACTOR, ids, { sessionId: session(28) }), { changed: 0, unchanged: 3, skipped: [] });
});

test('a seat someone else holds is skipped and named; nobody is replaced', async () => {
  const holder = await add('committee-of-presidents', 'Dayo Holder', { sessionId: session(29), fellowshipId: F[0] });
  const mover = (await members('committee-of-presidents')).find((m) => m.name === 'Ada One')!.id; // F[0], 2025/2026
  const other = (await members('committee-of-presidents')).find((m) => m.name === 'Bola Two')!.id; // F[1], 2025/2026
  const r = await changeEntries(sb, ctx, ACTOR, [mover, other], { sessionId: session(29) });
  assert.equal(r.changed, 1);
  assert.equal(r.skipped.length, 1);
  assert.equal(r.skipped[0].name, 'Ada One');
  assert.match(r.skipped[0].why, /already held by Dayo Holder/);
  const all = await members('committee-of-presidents');
  assert.ok(all.some((m) => m.id === holder && m.sessionId === session(29)), 'the holder keeps the seat');
  assert.equal(all.find((m) => m.id === mover)!.sessionId, session(28), 'the skipped one is left as it was');
  assert.equal(all.find((m) => m.id === other)!.sessionId, session(29));
});

test('two ticked people heading for the same seat: the first moves, the second is skipped', async () => {
  const a = await add('committee-of-general-secretaries', 'Efe First', { sessionId: session(27), fellowshipId: F[2] });
  const b = await add('committee-of-general-secretaries', 'Femi Second', { sessionId: session(28), fellowshipId: F[2] });
  const r = await changeEntries(sb, ctx, ACTOR, [a, b], { sessionId: session(29) });
  assert.equal(r.changed, 1);
  assert.equal(r.skipped.length, 1);
  const seated = (await members('committee-of-general-secretaries')).filter((m) => m.sessionId === session(29));
  assert.equal(seated.length, 1, 'never two General Secretaries for one fellowship in one session');
});

test('Alumni: position and fellowship for many at once; School Officials: past, all at once', async () => {
  const ids = [
    await add('alumni', 'Gbenga Old', { position: 'Treasurer', sessionId: session(27), fellowshipId: F[0] }),
    await add('alumni', 'Hauwa Old', { position: 'Secretary', sessionId: session(27), fellowshipId: F[1] }),
  ];
  const r = await changeEntries(sb, ctx, ACTOR, ids, { position: 'Household Executive', fellowshipId: F[2] });
  assert.equal(r.changed, 2);
  const al = (await members('alumni')).filter((m) => ids.includes(m.id));
  assert.ok(al.every((m) => m.position === 'Household Executive' && m.fellowshipId === F[2]));
  assert.ok(al.every((m) => m.sessionId === session(27)), 'the session they had is kept');

  const so = [
    await add('school-officials', 'Prof. Ibe', { position: 'Vice-Chancellor', isCurrent: true }),
    await add('school-officials', 'Dr Jide', { position: 'Registrar', isCurrent: true }),
  ];
  assert.equal((await changeEntries(sb, ctx, ACTOR, so, { isCurrent: false })).changed, 2);
  assert.ok((await members('school-officials')).filter((m) => so.includes(m.id)).every((m) => !m.isCurrent));
});
