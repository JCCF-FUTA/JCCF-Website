/**
 * npm run delete:old-leadership            → dry run: counts the documents, deletes nothing
 * npm run delete:old-leadership -- --apply → deletes them
 *
 * Leadership moved from Sanity to the backoffice's contact lists (Dec 2026, scripts/migrate-lists.mjs).
 * The old "executive generation" and "office order" documents were only hidden in Studio, but the dataset
 * is public, so anyone could still read them. This deletes every one of them, published and draft, and
 * prints the counts before and after. The schema types were removed too, so Studio can't recreate them.
 * Documents that something else still references are reported and left alone.
 * The weekly backup (Supabase + Sanity, to the private backups repo) keeps a copy from before.
 *
 * Needs NEXT_PUBLIC_SANITY_PROJECT_ID and SANITY_API_WRITE_TOKEN (from .env.local). Prints counts and ids
 * only (no names or contact details).
 */
import { createClient } from '@sanity/client';

const TYPES = ['executiveGeneration', 'officeOrder'];
const apply = process.argv.includes('--apply');
const projectId = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID;
const token = process.env.SANITY_API_WRITE_TOKEN;
if (!projectId || !token) {
  console.error(`[old-leadership] Missing ${!projectId ? 'NEXT_PUBLIC_SANITY_PROJECT_ID' : 'SANITY_API_WRITE_TOKEN'} (it reads drafts and deletes, so it needs the write token).`);
  process.exit(1);
}
const dataset = process.env.NEXT_PUBLIC_SANITY_DATASET || 'production';
const client = createClient({ projectId, dataset, apiVersion: '2024-10-01', useCdn: false, token, perspective: 'raw' });
const anon = createClient({ projectId, dataset, apiVersion: '2024-10-01', useCdn: false, perspective: 'published' });

const counts = async () => Object.fromEntries(await Promise.all(TYPES.map(async (t) => [t, await client.fetch(`count(*[_type == $t])`, { t })])));
const publicCount = () => anon.fetch(`count(*[_type in $types])`, { types: TYPES });

const docs = await client.fetch(`*[_type in $types]{ _id, _type }`, { types: TYPES });
const before = await counts();
console.log(`[old-leadership] Before: ${TYPES.map((t) => `${before[t]} ${t}`).join(', ')} (drafts included). Readable without a key: ${await publicCount()}.${apply ? '' : ' Dry run: nothing will change.'}`);
if (!docs.length) { console.log('[old-leadership] Nothing to delete.'); process.exit(0); }

const ids = docs.map((d) => d._id);
const referenced = await client.fetch(`*[references($ids) && !(_type in $types)]{ _id, _type, "refs": $ids }`, { ids, types: TYPES });
const blocked = new Set();
for (const r of referenced) {
  const doc = await client.getDocument(r._id);
  for (const id of ids) if (JSON.stringify(doc).includes(`"_ref":"${id}"`)) blocked.add(id);
}
const go = ids.filter((id) => !blocked.has(id));
for (const id of ids) console.log(`  ${blocked.has(id) ? 'keep (still referenced)' : 'delete'}  ${id}`);
if (!apply) { console.log(`[old-leadership] Would delete ${go.length}. Run again with --apply to delete.`); process.exit(0); }

const tx = client.transaction();
for (const id of go) tx.delete(id);
await tx.commit({ visibility: 'sync' });
const after = await counts();
console.log(`[old-leadership] Deleted ${go.length}. After: ${TYPES.map((t) => `${after[t]} ${t}`).join(', ')}. Readable without a key: ${await publicCount()}.`);
