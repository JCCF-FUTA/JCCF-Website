/**
 * npm run dispatch -- --date=2027-04-01 --dry
 * npm run dispatch -- --plan
 *
 * --dry (the default): shows what the daily job (lib/automations/dispatch.ts) would plan and send on a given
 * Lagos day, using the real database and Sanity, read-only: nothing is written and nothing is sent.
 * --plan: "Plan now" from the command line: saves today's 30-day plan in scheduled_messages, exactly as the
 * daily job's first step does. Never sends and never uses the day's allowance. Today only (no --date).
 * For your computer only (refuses to run on Vercel or with NODE_ENV=production). Prints counts, kinds,
 * subjects and programme titles; never an address, a person's name or a key.
 */
import { build } from 'esbuild';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
  console.error('This is a development tool: it does not run on Vercel or with NODE_ENV=production.');
  process.exit(1);
}
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const date = arg('date') ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date());
if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
  console.error('Use --date=YYYY-MM-DD (a Lagos date).');
  process.exit(1);
}
const planMode = process.argv.includes('--plan');
if (planMode && arg('date')) {
  console.error('--plan always plans from today (Lagos); leave out --date.');
  process.exit(1);
}
if (!planMode && !process.argv.includes('--dry')) console.log('(A dry run: nothing is written or sent. Use --plan to save the plan.)');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Inside node_modules so the bundle finds the app's packages (react, supabase-js, next-sanity…).
const out = path.join(root, 'node_modules/.cache/jccf-dispatch');
mkdirSync(out, { recursive: true });
const STUBS = {
  'server-only': 'export {};',
  'next/cache': 'export const revalidatePath = () => {}; export const revalidateTag = () => {};',
  'next/server': 'export const after = (t) => Promise.resolve().then(t); export class NextResponse extends Response { static json(b, i) { return Response.json(b, i); } }',
};
try {
  await build({
    entryPoints: [path.join(root, 'lib/automations/dispatch.ts')],
    outfile: path.join(out, 'dispatch.mjs'),
    bundle: true, platform: 'node', format: 'esm', target: 'node22', packages: 'external', logLevel: 'error',
    alias: { '@': root }, jsx: 'automatic',
    plugins: [{
      name: 'stubs',
      setup(b) {
        b.onResolve({ filter: /^(server-only|next\/cache|next\/server)$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
        b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: STUBS[a.path], loader: 'js' }));
      },
    }],
  });
  process.chdir(root);
  const { runDaily, planOnly } = await import(pathToFileURL(path.join(out, 'dispatch.mjs')).href);
  const line = (s = '') => console.log(s);
  if (planMode) {
    const p = await planOnly({ startedBy: 'npm run dispatch -- --plan' });
    line(`Planned from ${p.day}: ${p.inPlan} emails in the next 30 days (${p.added} new). Nothing was sent.`);
    for (const a of p.alerts) line(`  • ${a}`);
    for (const e of p.errors) line(`  ! ${e}`);
    process.exitCode = p.errors.length ? 1 : 0;
  }
  const r = planMode ? null : await runDaily({ date, dry: true });
  if (r) {
  line(`Day: ${r.day}${r.test ? '  ·  TEST MODE (only the executives would get copies)' : ''}${r.paused ? '  ·  PAUSED' : ''}`);
  if (!r.ready) line('Automatic emails are not set up yet (run migration 0012).');
  if (r.allowance) line(`Daily limit: ${r.allowance.limit} (cap ${r.allowance.cap}${r.allowance.brevoLeft != null ? `, Brevo left today ${r.allowance.brevoLeft}` : ''}).`);
  line(`Planned rows from this day to 30 days ahead: ${r.planned}`);
  line();
  line('Emails that day (priority, time in UTC, who):');
  if (!r.envelopes.length) line('  none');
  for (const e of r.envelopes) line(`  P${e.priority}  ${e.sendAt.slice(11, 16)}  ${e.granted}/${e.people} ${e.people === 1 ? 'person' : 'people'}  ${e.subject}  [${e.label}]`);
  line();
  line('Each planned message:');
  if (!r.outcomes.length) line('  none due');
  for (const o of r.outcomes) line(`  ${o.status.padEnd(8)} ${o.kind.padEnd(22)} ${o.title}${o.note ? `  (${o.note})` : ''}`);
  if (r.alerts.length) { line(); line('Would tell the executives:'); for (const a of r.alerts) line(`  • ${a}`); }
  if (r.errors.length) { line(); line('Problems:'); for (const e of r.errors) line(`  ! ${e}`); }
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}
