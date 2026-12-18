/**
 * npx tsx scripts/setup-programmes.ts            → dry run: shows what would change, writes nothing
 * npx tsx scripts/setup-programmes.ts --apply    → writes
 *
 * One-off setup for Programmes & Sermons (Group 8):
 * 1. Creates the five programme types in Sanity (Freshers Summit, Workers Retreat, Prayer & Prophetic Week,
 *    Teaching Week, JCCF Pulpit Rotation) from lib/programmes/programme-types.ts. A type already there is
 *    left exactly as it is, so running it twice changes nothing.
 * 2. Links existing programmes that have no type yet to the type their label or title names.
 * 3. Hides the COP Retreat: every programme whose title or label says "COP Retreat" gets hidden: true
 *    (kept in Sanity, shown nowhere, its sermons left out too), and its planned automatic emails are skipped.
 *
 * Uses NEXT_PUBLIC_SANITY_PROJECT_ID, NEXT_PUBLIC_SANITY_DATASET and SANITY_API_WRITE_TOKEN, plus
 * NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) for the emails, all from
 * .env.local, which is never committed. Prints titles and ids only.
 */
import { createClient as sanityClient } from '@sanity/client';
import { createClient as supabaseClient } from '@supabase/supabase-js';
import { DEFAULT_TYPES, findType } from '../lib/programmes/programme-types';

try { process.loadEnvFile('.env.local'); } catch { /* the variables may already be set */ }
const apply = process.argv.includes('--apply');
const projectId = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID;
const token = process.env.SANITY_API_WRITE_TOKEN;
if (!projectId || !token) { console.error('[setup] Needs NEXT_PUBLIC_SANITY_PROJECT_ID and SANITY_API_WRITE_TOKEN. Nothing was changed.'); process.exit(1); }

const sanity = sanityClient({ projectId, dataset: process.env.NEXT_PUBLIC_SANITY_DATASET || 'production', apiVersion: '2025-10-01', token, useCdn: false });
const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const sbKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

const COP = /\bCOP\b[\s\S]*retreat/i;
const typeId = (slug: string) => `programmeType-${slug}`;

type P = { _id: string; title: string; kind: string | null; start: string; hidden: boolean | null; typeRef: string | null };

// tsx runs this file as CommonJS (the package isn't "type": "module"), so no top-level await.
async function main() {
  console.log(`[setup] ${apply ? 'Writing.' : 'Dry run: nothing will be written.'}`);

  // 1. Programme types
  const existing = new Set(await sanity.fetch<string[]>(`*[_type == "programmeType"].slug.current`));
  const tx = sanity.transaction();
  for (const t of DEFAULT_TYPES) {
    if (existing.has(t.slug)) { console.log(`  keep    type ${t.name} (already there)`); continue; }
    console.log(`  create  type ${t.name}`);
    tx.createIfNotExists({
      _id: typeId(t.slug), _type: 'programmeType', name: t.name, slug: { _type: 'slug', current: t.slug },
      hasSermons: t.hasSermons, sermonModel: t.sermonModel, days: t.days, sermonDays: t.sermonDays,
      offDays: t.offDays.map((d, i) => ({ _key: `off${i}`, _type: 'offDay', ...d })),
      livestreamAllowed: t.livestreamAllowed, defaultMinisters: t.defaultMinisters, defaultDescription: t.defaultDescription,
      series: t.series, aliases: t.aliases,
    });
  }
  const savedIds = new Map((await sanity.fetch<{ _id: string; slug: string }[]>(`*[_type == "programmeType" && !(_id in path("drafts.**"))]{ _id, "slug": slug.current }`)).map((x) => [x.slug, x._id]));

  // 2 and 3. Programmes
  const programmes = await sanity.fetch<P[]>(`*[_type == "programme" && !(_id in path("drafts.**"))] | order(start asc){ _id, title, kind, start, hidden, "typeRef": programmeType._ref }`);
  const hide: P[] = [];
  for (const p of programmes) {
    if (COP.test(`${p.title} ${p.kind ?? ''}`)) {
      hide.push(p);
      console.log(p.hidden ? `  keep    hidden: ${p.title} (${p._id})` : `  hide    ${p.title} (${p._id}, ${p.start.slice(0, 10)})`);
      if (!p.hidden) tx.patch(p._id, (x) => x.set({ hidden: true }));
      continue;
    }
    if (p.typeRef) continue;
    const t = findType(p.kind, DEFAULT_TYPES) ?? DEFAULT_TYPES.find((d) => [d.name, ...d.aliases].some((n) => p.title.toLowerCase().includes(n.toLowerCase())));
    if (!t) continue;
    console.log(`  link    ${p.title} → ${t.name}`);
    tx.patch(p._id, (x) => x.set({ programmeType: { _type: 'reference', _ref: savedIds.get(t.slug) ?? typeId(t.slug) } }));
  }
  if (!hide.length) console.log('  (No COP Retreat programme in Sanity. The built-in fallback list no longer has one either.)');

  // Automatic emails for the hidden programmes
  if (hide.length) {
    if (!sbUrl || !sbKey) console.log('  ! No Supabase keys: planned emails for the COP Retreat weren’t checked.');
    else {
      const db = supabaseClient(sbUrl, sbKey, { auth: { persistSession: false } });
      const ids = hide.map((p) => p._id);
      const { data, error } = await db.from('scheduled_messages').select('id, kind, status, send_at').in('ref', ids).in('status', ['planned', 'ready']);
      if (error) console.log(`  ! Couldn’t read scheduled emails: ${error.message}`);
      else {
        for (const m of data ?? []) console.log(`  skip    email ${m.kind} planned for ${String(m.send_at).slice(0, 10)}`);
        if (!data?.length) console.log('  (No planned emails for the COP Retreat.)');
        if (apply && data?.length) {
          const r = await db.from('scheduled_messages').update({ status: 'skipped', error: 'The programme was hidden from the website.', updated_at: new Date().toISOString() }).in('id', data.map((m) => m.id));
          if (r.error) console.log(`  ! Couldn’t skip them: ${r.error.message}`);
        }
      }
    }
  }

  if (apply) await tx.commit();
  console.log(apply ? '[setup] Done.' : '[setup] Dry run only. Run again with --apply to write.');
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
