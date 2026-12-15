/**
 * npm run backfill:reminders            → dry run: counts programmes without the reminders switch, changes nothing
 * npm run backfill:reminders -- --apply → sets "Send reminders for this programme" on for them
 *
 * Programmes made before Dec 2026 have no remindersEnabled value. The site already treats a missing value
 * as on (lib/automations/plan.ts remindersOn, lib/admin-content/values.ts), so this changes no email: it
 * makes Studio and the backoffice show the switch ticked. setIfMissing: a programme someone switched off
 * stays off. Published programmes and drafts. Safe to run again.
 *
 * Needs NEXT_PUBLIC_SANITY_PROJECT_ID and, for --apply, SANITY_API_WRITE_TOKEN (from .env.local).
 * Prints counts and programme titles only (both public on the site).
 */
import { createClient } from '@sanity/client';

const apply = process.argv.includes('--apply');
const projectId = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID;
const token = process.env.SANITY_API_WRITE_TOKEN || process.env.SANITY_API_READ_TOKEN;
if (!projectId || (apply && !process.env.SANITY_API_WRITE_TOKEN)) {
  console.error(`[reminders] Missing ${projectId ? 'SANITY_API_WRITE_TOKEN' : 'NEXT_PUBLIC_SANITY_PROJECT_ID'}.`);
  process.exit(1);
}
const client = createClient({ projectId, dataset: process.env.NEXT_PUBLIC_SANITY_DATASET || 'production', apiVersion: '2024-10-01', useCdn: false, token, perspective: 'raw' });

const missing = await client.fetch(`*[_type == "programme" && !defined(remindersEnabled)]{ _id, title }`);
const off = await client.fetch(`count(*[_type == "programme" && remindersEnabled == false])`);
const total = await client.fetch(`count(*[_type == "programme"])`);
console.log(`[reminders] ${total} programme documents (drafts included): ${missing.length} without the switch, ${off} switched off (left alone).${apply ? '' : ' Dry run: nothing will change.'}`);
for (const p of missing) console.log(`  ${p._id.startsWith('drafts.') ? '(draft) ' : ''}${p.title ?? p._id}`);
if (!missing.length) { console.log('[reminders] Nothing to do.'); process.exit(0); }
if (!apply) { console.log('[reminders] Dry run only. Run again with --apply to write.'); process.exit(0); }

const tx = client.transaction();
for (const p of missing) tx.patch(p._id, (q) => q.setIfMissing({ remindersEnabled: true }));
await tx.commit({ visibility: 'async' });
const after = await client.fetch(`count(*[_type == "programme" && !defined(remindersEnabled)])`);
console.log(`[reminders] Done: ${missing.length} set on. Without the switch now: ${after}.`);
