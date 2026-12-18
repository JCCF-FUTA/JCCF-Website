/**
 * npm test              → every tests/*.test.ts
 * npm test -- import    → only test files whose name contains "import"
 *
 * Each test file is bundled with esbuild (so the app's "@/…" imports and TypeScript work), then run with
 * Node's built-in test runner. The database is PGlite: Postgres in memory, with the real migrations run
 * into it. No Supabase project, keys or network are used.
 *
 * Stubbed while testing: `server-only`, `next/server` (`after()` work is collected so a test can wait for
 * it), `next/cache`, `next/headers` (draft mode is always off), and `@/lib/supabase/admin` (returns the
 * test's database; see helpers/fake-supabase.ts).
 */
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outdir = path.join(root, 'node_modules/.cache/jccf-tests');
const only = process.argv.slice(2);
const files = readdirSync(path.join(root, 'tests'))
  .filter((f) => f.endsWith('.test.ts') && (!only.length || only.some((o) => f.includes(o))))
  .sort();
if (!files.length) {
  console.error('No test files matched.');
  process.exit(1);
}

const STUBS = {
  'server-only': 'export {};',
  'next/server': `
    export const after = (task) => { (globalThis.__afterTasks ??= []).push(Promise.resolve().then(task)); };
    export class NextResponse extends Response {
      static json(body, init) { return Response.json(body, init); }
      static redirect(url, status) { return Response.redirect(url, status); }
    }`,
  'next/cache': 'export const revalidatePath = () => {}; export const revalidateTag = () => {};',
  'next/headers': 'export const draftMode = async () => ({ isEnabled: false, enable() {}, disable() {} });',
  '@/lib/supabase/admin': 'export const supabaseAdmin = () => globalThis.__testSupabase ?? null;',
};

rmSync(outdir, { recursive: true, force: true });
await build({
  entryPoints: files.map((f) => path.join(root, 'tests', f)),
  outdir,
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  packages: 'external',
  alias: { '@': root },
  logLevel: 'warning',
  plugins: [{
    name: 'stubs',
    setup(b) {
      const filter = new RegExp(`^(${Object.keys(STUBS).map((k) => k.replace(/[/@]/g, '\\$&')).join('|')})$`);
      b.onResolve({ filter }, (a) => ({ path: a.path, namespace: 'stub' }));
      // lib/api.ts and others import the admin client by a relative path.
      b.onResolve({ filter: /(^|\/)supabase\/admin$/ }, (a) =>
        path.resolve(a.resolveDir, a.path) === path.join(root, 'lib/supabase/admin') ? { path: '@/lib/supabase/admin', namespace: 'stub' } : undefined);
      b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: STUBS[a.path], loader: 'js' }));
    },
  }],
});

const res = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...files.map((f) => path.join(outdir, f.replace(/\.ts$/, '.mjs')))], {
  stdio: 'inherit',
  cwd: root,
});
process.exit(res.status ?? 1);
