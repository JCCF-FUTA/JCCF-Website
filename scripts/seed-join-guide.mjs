/**
 * npm run seed:join            → dry run: shows what would be created, changes nothing
 * npm run seed:join -- --apply → creates the "Join JCCF guide" document in Sanity
 *
 * Puts the registration guide (/join-jccf) into Studio so executives can edit it. The content is the one in
 * lib/join/guide.ts, taken only from the 2024 constitution. Creates the document only if there isn't one:
 * it never overwrites edits made in Studio. The fields the constitution doesn't cover (University
 * registration, where to apply, this semester's dates, renewal) are left empty, so the site hides them.
 *
 * Needs NEXT_PUBLIC_SANITY_PROJECT_ID and, for --apply, SANITY_API_WRITE_TOKEN (from .env.local if present).
 */
import { createClient } from '@sanity/client';
import { JOIN_GUIDE_SEED } from '../lib/join/guide.ts';

/** The seed as a Sanity document: every array item gets its _type. */
export function joinGuideDocument(seed = JOIN_GUIDE_SEED) {
  return {
    _id: 'joinGuide',
    _type: 'joinGuide',
    intro: seed.intro,
    timing: seed.timing,
    requirements: seed.requirements.map((r) => ({ _type: 'requirementGroup', ...r })),
    steps: seed.steps.map((s) => ({ _type: 'joinStep', ...s, documents: s.documents ?? [] })),
    faq: seed.faq.map((f) => ({ _type: 'faqItem', ...f })),
  };
}

async function main() {
  const apply = process.argv.includes('--apply');
  const env = (k) => process.env[k];
  const missing = ['NEXT_PUBLIC_SANITY_PROJECT_ID', ...(apply ? ['SANITY_API_WRITE_TOKEN'] : [])].filter((k) => !env(k));
  if (missing.length) {
    console.error(`[join] Needs ${missing.join(', ')}. Nothing was changed.`);
    process.exit(1);
  }
  const client = createClient({
    projectId: env('NEXT_PUBLIC_SANITY_PROJECT_ID'),
    dataset: env('NEXT_PUBLIC_SANITY_DATASET') || 'production',
    apiVersion: '2025-10-01',
    token: env('SANITY_API_WRITE_TOKEN') || env('SANITY_API_READ_TOKEN') || undefined,
    useCdn: false,
    perspective: 'raw',
  });
  const exists = await client.fetch(`count(*[_id in ["joinGuide", "drafts.joinGuide"]])`);
  if (exists) {
    console.log('[join] The guide is already in Sanity. Nothing to do (edits made in Studio are kept).');
    return;
  }
  const doc = joinGuideDocument();
  console.log(`[join] Would create the guide: ${doc.requirements.length} requirement groups, ${doc.steps.length} steps, ${doc.faq.length} questions.`);
  for (const s of doc.steps) console.log(`  step: ${s.title}`);
  if (!apply) {
    console.log('[join] Dry run only. Run again with --apply to write.');
    return;
  }
  await client.createIfNotExists(doc);
  console.log('[join] Created. Edit it in Studio → Join JCCF guide.');
}

// Run only as the script itself (not when a test imports it)
if (process.argv[1]?.endsWith('seed-join-guide.mjs')) {
  main().catch((err) => {
    console.error('[join] Failed:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
