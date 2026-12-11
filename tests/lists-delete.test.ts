import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { listBySlug, loadContext, loadMembers, type ListContext } from '@/lib/lists/data';
import { deletePeople, previewDelete, purgeExpired, purgePeople, recentlyDeleted, removeEntries, restorePeople, undoRemove, DELETED_PERSON } from '@/lib/lists/delete';
import { addEntry } from '@/lib/lists/members';
import { freshDb } from './helpers/db';
import { fakeSupabase } from './helpers/fake-supabase';

// Part 4: remove from a list, delete completely, restore, and the 30-day purge.

let db: Awaited<ReturnType<typeof freshDb>>;
let sb: ReturnType<typeof fakeSupabase>;
let ctx: ListContext;
const ACTOR = 'exec@example.com';
const session = (n: number) => ctx.sessions.find((s) => s.generation_number === n)!.id;
const office = (name: string) => ctx.offices.find((o) => o.name === name)!.id;
const listId = (slug: string) => listBySlug(ctx, slug)!.id;
const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const contactId = async (name: string) => (await one<{ id: string }>('select id from contacts where full_name = $1', [name]))?.id;

async function add(slug: string, person: string | { full_name: string; email?: string; phone?: string }, input: Parameters<typeof addEntry>[5], replace = false) {
  const who = typeof person === 'string' ? { contactId: (await contactId(person))! } : { person };
  const r = await addEntry(sb, ctx, ACTOR, slug, who, input, replace);
  assert.equal(r.ok, true, JSON.stringify(r));
  return (r as { memberId: string }).memberId;
}

before(async () => {
  db = await freshDb();
  sb = fakeSupabase(db);
  await db.exec(`insert into sessions (generation_number, start_year, end_year, is_current) values (28, 2025, 2026, false), (29, 2026, 2027, true)`);
  ctx = await loadContext(sb);
});

test('remove from this list: only that entry goes; undo puts it back in its seat', async () => {
  const cop = await add('committee-of-presidents', { full_name: 'Tolu Ade', email: 'tolu@example.com', phone: '0803 111 2222' }, { sessionId: session(29), fellowshipId: 'fellowship-rcf' });
  await add('alumni', 'Tolu Ade', { position: 'President, RCF', sessionId: session(28), fellowshipId: 'fellowship-rcf' });

  const r = await removeEntries(sb, ctx, ACTOR, [cop]);
  assert.deepEqual(r.names, ['Tolu Ade']);
  assert.equal((await one<{ deleted_at: string | null }>('select deleted_at from contacts where full_name = $1', ['Tolu Ade']))!.deleted_at, null);
  assert.equal((await loadMembers(sb, ctx, listId('committee-of-presidents'))).length, 0);
  assert.equal((await loadMembers(sb, ctx, listId('alumni'))).length, 1, 'still on Alumni');
  const h = await one<{ summary: string }>(`select summary from audit_log where action = 'removed from list' order by id desc limit 1`);
  assert.equal(h!.summary, 'Removed Tolu Ade (President, RCF, 2026/2027) from Committee of Presidents');

  const u = await undoRemove(sb, ctx, ACTOR, [cop]);
  assert.equal(u.restored, 1);
  assert.equal((await one<{ seat: string }>('select seat from contact_list_members where id = $1', [cop]))!.seat, `cop|${session(29)}|fellowship-rcf`);
});

test('undo leaves a seat alone if someone else took it meanwhile', async () => {
  const cop = (await loadMembers(sb, ctx, listId('committee-of-presidents')))[0].id;
  await removeEntries(sb, ctx, ACTOR, [cop]);
  await add('committee-of-presidents', { full_name: 'David Oke' }, { sessionId: session(29), fellowshipId: 'fellowship-rcf' });
  const u = await undoRemove(sb, ctx, ACTOR, [cop]);
  assert.deepEqual([u.restored, u.kept], [0, 1]);
  assert.deepEqual((await loadMembers(sb, ctx, listId('committee-of-presidents'))).map((m) => m.name), ['David Oke']);
});

test('delete completely: off every list, into Recently deleted, with a warning for the Leadership page', async () => {
  await add('household-executives', { full_name: 'Grace Obi', email: 'grace@example.com', phone: '0809 555 0101' }, { sessionId: session(29), officeId: office('General Secretary'), fellowshipId: 'fellowship-rcf' });
  await add('committee-of-presidents', 'Grace Obi', { sessionId: session(29), fellowshipId: 'fellowship-gsf' });
  await add('alumni', 'Grace Obi', { position: 'Treasurer' });
  await db.query(`update contact_list_members set photo_public_id = 'jccf/leadership/grace', photo_url = 'https://res.cloudinary.com/x/image/upload/jccf/leadership/grace' where office_id is not null`);
  const grace = (await contactId('Grace Obi'))!;

  assert.deepEqual(await previewDelete(sb, ctx, [grace]), [{ id: grace, name: 'Grace Obi', lists: 3, isPublic: true }]);
  const d = await deletePeople(sb, ctx, ACTOR, [grace]);
  assert.deepEqual(d.names, ['Grace Obi']);
  const live = await one<{ n: number }>('select count(*)::int as n from contact_list_members where contact_id = $1 and deleted_at is null', [grace]);
  assert.equal(live!.n, 0);

  const bin = await recentlyDeleted(sb, ctx);
  const g = bin.find((p) => p.id === grace)!;
  assert.equal(g.entries.length, 3);
  assert.equal(g.deletedBy, ACTOR);
  assert.equal(g.daysLeft, 30);
  assert.ok((await one<{ summary: string }>(`select summary from audit_log where action = 'deleted' and contact_id = $1`, [grace]))!.summary.includes('removed from 3 lists'));
});

test('restore: same lists and seats; a seat filled since is asked about, never overwritten', async () => {
  const grace = (await contactId('Grace Obi'))!;
  // Someone took the General Secretary seat while Grace was deleted.
  await add('household-executives', { full_name: 'Ngozi Eze' }, { sessionId: session(29), officeId: office('General Secretary') });

  const ask = await restorePeople(sb, ctx, ACTOR, [grace]);
  assert.equal(ask.restored.length, 0);
  assert.equal(ask.questions.length, 1);
  assert.equal(ask.questions[0].holder.name, 'Ngozi Eze');
  assert.equal(ask.questions[0].seat, 'General Secretary, 2026/2027');
  assert.ok((await one<{ deleted_at: string | null }>('select deleted_at from contacts where id = $1', [grace]))!.deleted_at, 'not restored until answered');

  const done = await restorePeople(sb, ctx, ACTOR, [grace], { [ask.questions[0].memberId]: 'keep' });
  assert.deepEqual(done.restored, ['Grace Obi']);
  assert.equal(done.kept, 1);
  const hx = await loadMembers(sb, ctx, listId('household-executives'));
  assert.deepEqual(hx.filter((m) => m.officeId === office('General Secretary')).map((m) => m.name), ['Ngozi Eze']);
  assert.equal((await loadMembers(sb, ctx, listId('alumni'))).filter((m) => m.name === 'Grace Obi').length, 1);
  assert.equal((await loadMembers(sb, ctx, listId('committee-of-presidents'))).filter((m) => m.name === 'Grace Obi').length, 1);
});

test('restore with “replace” takes the seat back; only that entry of the other person goes', async () => {
  const grace = (await contactId('Grace Obi'))!;
  await deletePeople(sb, ctx, ACTOR, [grace]);
  // Grace's General Secretary entry was left removed when Ngozi kept the seat; put her back in it first.
  const gs = (await one<{ id: string }>(`select id from contact_list_members where contact_id = $1 and office_id is not null`, [grace]))!.id;
  await db.query(`update contact_list_members set deleted_at = (select deleted_at from contacts where id = $1) where id = $2`, [grace, gs]);
  const ask = await restorePeople(sb, ctx, ACTOR, [grace]);
  const done = await restorePeople(sb, ctx, ACTOR, [grace], { [ask.questions[0].memberId]: 'replace' });
  assert.deepEqual(done.restored, ['Grace Obi']);
  const hx = await loadMembers(sb, ctx, listId('household-executives'));
  assert.deepEqual(hx.filter((m) => m.officeId === office('General Secretary')).map((m) => m.name), ['Grace Obi']);
  assert.ok(await contactId('Ngozi Eze'), 'Ngozi stays in contacts');
});

test('the 30-day purge: photos deleted, person gone, history wiped of their name, email and phone', async () => {
  const grace = (await contactId('Grace Obi'))!;
  await deletePeople(sb, ctx, ACTOR, [grace]);
  await add('alumni', { full_name: 'Recent Person' }, { position: 'Secretary' });
  await deletePeople(sb, ctx, ACTOR, [(await contactId('Recent Person'))!]);
  // A removed entry of someone who stays, 40 days old.
  const old = (await loadMembers(sb, ctx, listId('committee-of-presidents'))).find((m) => m.name === 'David Oke')!.id;
  await removeEntries(sb, ctx, ACTOR, [old]);
  await db.exec(`update contact_list_members set deleted_at = now() - interval '40 days' where id = '${old}'`);
  await db.query(`update contacts set deleted_at = now() - interval '31 days' where id = $1`, [grace]);

  const destroyed: string[] = [];
  const r = await purgeExpired(sb, { destroy: async (id) => { destroyed.push(id); return true; } });
  assert.deepEqual([r.people, r.entries], [1, 1]);
  assert.deepEqual(destroyed, ['jccf/leadership/grace']);
  assert.equal(await contactId('Grace Obi'), undefined);
  assert.ok(await contactId('Recent Person'), 'deleted 0 days ago: kept');
  assert.ok(await contactId('David Oke'), 'only the removed entry went');

  const leaks = await one<{ n: number }>(`select count(*)::int as n from audit_log where summary || coalesce(before::text, '') || coalesce(after::text, '') ~ '(Grace Obi|grace@example.com|0809 555 0101)'`);
  assert.equal(leaks!.n, 0);
  const wiped = await one<{ n: number }>(`select count(*)::int as n from audit_log where contact_id = $1 and summary like $2`, [grace, `%${DELETED_PERSON}%`]);
  assert.ok(wiped!.n >= 3);
  assert.ok(await one(`select 1 from audit_log where action = 'deleted permanently' and contact_id = $1`, [grace]));
  // Ngozi's “replaced” entry named Grace: wiped too.
  assert.ok(await one(`select 1 from audit_log where action = 'replaced in seat' and summary = $1`, [`Replaced Ngozi Eze with ${DELETED_PERSON} (General Secretary, 2026/2027)`]));
});

test('delete permanently now: only people in Recently deleted', async () => {
  const live = (await contactId('David Oke'))!;
  const recent = (await contactId('Recent Person'))!;
  const r = await purgePeople(sb, ACTOR, [live, recent], { destroy: async () => true });
  assert.equal(r.people, 1);
  assert.ok(await contactId('David Oke'));
  assert.equal(await contactId('Recent Person'), undefined);
});
