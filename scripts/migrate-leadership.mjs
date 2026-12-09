/**
 * npm run migrate:leadership            → dry run: shows what would change, changes nothing
 * npm run migrate:leadership -- --apply → writes
 * Add --skip-constitution to leave out the officers named in the constitution (see below).
 *
 * Leadership became "executive generations" (Dec 2026). This:
 *  1. Creates the 29th generation (2026/2027) and marks it current, unless another generation is already
 *     current. Every published Leader entry in the Household Executive or Unit coordinator group is copied
 *     into it as an officer (office, name, photo with its alt text, the President's quote as a short bio).
 *  2. Adds officers the 2024 constitution names (Appendix V): the 26th generation's President, Vice President,
 *     General Secretary and Drama Coordinator, and the 2nd generation's Prayer Coordinator.
 *  3. Creates the Office order document with the constitution's order, if there isn't one.
 *
 * Nothing is deleted: Leader entries stay where they are (staff advisers and patrons still come from them),
 * officers already in a generation are left alone (matched by office + name), and it is safe to run again.
 * Department and level from old Leader entries aren't copied: generations show fellowships instead.
 *
 * Needs NEXT_PUBLIC_SANITY_PROJECT_ID and, for --apply, SANITY_API_WRITE_TOKEN (from .env.local if present).
 * Prints offices and names only (both public on the site).
 */
import { createClient } from '@sanity/client';
import { randomUUID } from 'node:crypto';
import { DEFAULT_OFFICE_ORDER, memberKey, ordinal } from '../lib/leadership/offices.ts';
import { FROM_CONSTITUTION } from '../lib/leadership/constitution.ts';

export const CURRENT = { number: 29, session: '2026/2027' };

export { FROM_CONSTITUTION };

const officers = (n) => `${n} officer${n === 1 ? '' : 's'}`;
const key = () => randomUUID().replace(/-/g, '').slice(0, 12);

/** An old Leader entry as an officer of a generation. */
export function memberFromLeader(l) {
  return {
    _key: key(), _type: 'executiveMember',
    office: String(l.office).replace(/^household\s+/i, '').trim(),
    fullName: String(l.name).trim(),
    ...(l.photo?.asset?._ref && { photo: { _type: 'image', asset: { _type: 'reference', _ref: l.photo.asset._ref }, alt: l.photo.alt || `Portrait of ${l.name}` } }),
    ...(l.quote && { shortBio: String(l.quote).slice(0, 300) }),
  };
}

/**
 * What the migration would do. Pure: takes what's in Sanity, returns creates and patches.
 * leaders: published Leader docs { _id, name, office, group, photo, quote }
 * generations: { _id, number, session, isCurrent, members: [{ office, fullName }] }
 */
export function planLeadershipMigration({ leaders, generations, hasOfficeOrder, withConstitution = true }) {
  const creates = [];
  const patches = [];
  const notes = [];
  const byNumber = new Map(generations.map((g) => [g.number, g]));
  const someoneCurrent = generations.find((g) => g.isCurrent);

  const wanted = new Map(); // number → members to have
  const add = (n, m) => { if (!wanted.has(n)) wanted.set(n, []); wanted.get(n).push(m); };

  const fromLeaders = leaders.filter((l) => (l.group ?? 'executive') !== 'adviser' && l.name && l.office && !/to be confirmed/i.test(l.name));
  for (const l of fromLeaders) add(CURRENT.number, memberFromLeader(l));
  if (!fromLeaders.length) notes.push('No Household Executive or Unit coordinator Leader entries with real names in Sanity: the 29th generation starts with no officers. Import them from /backoffice/leadership/import.');
  if (withConstitution) for (const c of FROM_CONSTITUTION) add(c.number, { _key: key(), _type: 'executiveMember', office: c.office, fullName: c.fullName });
  if (!wanted.has(CURRENT.number)) wanted.set(CURRENT.number, []);

  for (const [number, members] of [...wanted.entries()].sort((a, b) => b[0] - a[0])) {
    const prior = byNumber.get(number);
    const have = new Set((prior?.members ?? []).map((m) => memberKey(m.office, m.fullName)));
    const fresh = [];
    for (const m of members) {
      const k = memberKey(m.office, m.fullName);
      if (have.has(k)) continue;
      have.add(k);
      fresh.push(m);
    }
    const isCurrent = number === CURRENT.number;
    if (!prior) {
      const markCurrent = isCurrent && !someoneCurrent;
      if (isCurrent && someoneCurrent) notes.push(`The ${ordinal(someoneCurrent.number)} generation is already marked current, so the 29th isn't. Change it in Studio if that's wrong.`);
      creates.push({
        _id: `executive-generation-${number}`, _type: 'executiveGeneration', number,
        ...(isCurrent && { session: CURRENT.session }),
        ...(markCurrent && { isCurrent: true }),
        members: fresh,
      });
      continue;
    }
    const set = {};
    if (isCurrent && !prior.session) set.session = CURRENT.session;
    if (isCurrent && !prior.isCurrent && !someoneCurrent) set.isCurrent = true;
    if (fresh.length || Object.keys(set).length) patches.push({ id: prior._id, number, set, append: fresh });
  }

  const officeOrder = hasOfficeOrder ? null : {
    _id: 'officeOrder', _type: 'officeOrder',
    offices: DEFAULT_OFFICE_ORDER.map((o, i) => ({ _key: `o${i}`, _type: 'officeEntry', office: o.office, alsoCalled: o.alsoCalled ?? [] })),
  };
  return { creates, patches, officeOrder, notes };
}

async function main() {
  const apply = process.argv.includes('--apply');
  const withConstitution = !process.argv.includes('--skip-constitution');
  const env = (k) => process.env[k];
  const missing = ['NEXT_PUBLIC_SANITY_PROJECT_ID', ...(apply ? ['SANITY_API_WRITE_TOKEN'] : [])].filter((k) => !env(k));
  if (missing.length) {
    console.error(`[leadership] Needs ${missing.join(', ')}. Nothing was changed.`);
    process.exit(1);
  }
  const client = createClient({
    projectId: env('NEXT_PUBLIC_SANITY_PROJECT_ID'),
    dataset: env('NEXT_PUBLIC_SANITY_DATASET') || 'production',
    apiVersion: '2025-10-01',
    token: env('SANITY_API_WRITE_TOKEN') || env('SANITY_API_READ_TOKEN') || undefined,
    useCdn: false,
    perspective: 'published',
  });

  const data = await client.fetch(`{
    "leaders": *[_type == "leader"] | order(coalesce(order, 99) asc){ _id, name, office, group, photo, quote },
    "generations": *[_type == "executiveGeneration"]{ _id, number, session, isCurrent, "members": coalesce(members[]{ office, fullName }, []) },
    "hasOfficeOrder": defined(*[_id == "officeOrder"][0]._id)
  }`);
  const plan = planLeadershipMigration({ ...data, withConstitution });

  console.log(`[leadership] ${data.leaders.length} Leader entries, ${data.generations.length} generations in Sanity.${apply ? '' : ' Dry run: nothing will change.'}`);
  for (const c of plan.creates) {
    console.log(`  create ${ordinal(c.number)} generation${c.session ? ` (${c.session})` : ''}${c.isCurrent ? ', marked current' : ''}: ${officers(c.members.length)}`);
    for (const m of c.members) console.log(`    + ${m.office}: ${m.fullName}`);
  }
  for (const p of plan.patches) {
    console.log(`  update ${ordinal(p.number)} generation${Object.keys(p.set).length ? ` (set ${Object.keys(p.set).join(', ')})` : ''}: add ${officers(p.append.length)}`);
    for (const m of p.append) console.log(`    + ${m.office}: ${m.fullName}`);
  }
  if (plan.officeOrder) console.log(`  create Office order: ${plan.officeOrder.offices.map((o) => o.office).join(' → ')}`);
  for (const n of plan.notes) console.log(`  note: ${n}`);
  if (!plan.creates.length && !plan.patches.length && !plan.officeOrder) { console.log('[leadership] Nothing to do.'); return; }

  if (!apply) {
    console.log('[leadership] Dry run only. Run again with --apply to write.');
    return;
  }
  const tx = client.transaction();
  for (const c of plan.creates) tx.createIfNotExists(c);
  for (const p of plan.patches) {
    let patch = client.patch(p.id);
    if (Object.keys(p.set).length) patch = patch.set(p.set);
    if (p.append.length) patch = patch.setIfMissing({ members: [] }).append('members', p.append);
    tx.patch(patch);
  }
  if (plan.officeOrder) tx.createIfNotExists(plan.officeOrder);
  await tx.commit({ visibility: 'sync' });
  console.log('[leadership] Done. The Leadership page shows it within a minute (or once the Sanity webhook fires).');
}

// Run only as the script itself (not when a test imports the plan)
if (process.argv[1]?.endsWith('migrate-leadership.mjs')) {
  main().catch((err) => {
    console.error('[leadership] Failed:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
