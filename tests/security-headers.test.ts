import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contentSecurityPolicy, STUDIO_CSP, supabaseOrigin } from '@/lib/csp';
import config from '../next.config';

const directive = (csp: string, name: string) => csp.split('; ').find((d) => d.startsWith(`${name} `))?.split(' ').slice(1) ?? [];

test('the policy allows only the services the site uses, and no framing', () => {
  const csp = contentSecurityPolicy();
  assert.deepEqual(directive(csp, 'frame-ancestors'), ["'none'"]);
  assert.deepEqual(directive(csp, 'object-src'), ["'none'"]);
  assert.deepEqual(directive(csp, 'default-src'), ["'self'"]);
  assert.ok(directive(csp, 'script-src').includes('https://challenges.cloudflare.com'));
  assert.ok(directive(csp, 'script-src').includes('https://telegram.org'));
  assert.ok(directive(csp, 'frame-src').includes('https://www.youtube-nocookie.com'));
  assert.ok(directive(csp, 'img-src').includes('https://cdn.sanity.io'));
  assert.ok(directive(csp, 'img-src').includes('https://res.cloudinary.com'));
  assert.ok(directive(csp, 'style-src').includes('https://fonts.googleapis.com'));
  assert.ok(directive(csp, 'font-src').includes('https://fonts.gstatic.com'));
  assert.ok(csp.includes('upgrade-insecure-requests'));
  // Not in production, and not on public pages.
  for (const bad of ["'unsafe-eval'", "'wasm-unsafe-eval'", 'blob:']) assert.ok(!directive(csp, 'script-src').includes(bad), bad);
  assert.ok(!directive(csp, 'worker-src').includes('blob:'));
  assert.ok(!csp.includes('behold'), 'Behold only when a feed is set');
  assert.ok(!csp.includes('*.'.concat(' ')), 'no bare wildcards');
  assert.ok(!/(^|\s)\*(\s|;|$)/.test(csp), 'no bare *');
});

test('no policy lets scripts load from any website (no bare https:, http: or *), Studio included', () => {
  const policies = [contentSecurityPolicy(), contentSecurityPolicy({ wasm: true }), contentSecurityPolicy({ preview: true, behold: true }), STUDIO_CSP];
  for (const csp of policies) {
    const scripts = directive(csp, 'script-src');
    assert.ok(scripts.length > 0, `script-src is set: ${csp}`);
    for (const bad of ['https:', 'http:', '*', 'data:']) assert.ok(!scripts.includes(bad), `${bad} in ${scripts.join(' ')}`);
  }
  assert.deepEqual(directive(contentSecurityPolicy(), 'script-src'), ["'self'", "'unsafe-inline'", 'https://challenges.cloudflare.com', 'https://telegram.org']);
});

test('ffmpeg.wasm is allowed on the sermon upload pages only; Behold only when configured', () => {
  const wasm = contentSecurityPolicy({ wasm: true });
  assert.ok(directive(wasm, 'script-src').includes("'wasm-unsafe-eval'"));
  assert.ok(directive(wasm, 'worker-src').includes('blob:'));
  assert.ok(!directive(wasm, 'script-src').includes("'unsafe-eval'"));
  assert.ok(directive(contentSecurityPolicy({ behold: true }), 'script-src').includes('https://w.behold.so'));
  assert.ok(directive(contentSecurityPolicy({ dev: true }), 'script-src').includes("'unsafe-eval'"), 'React needs eval in development only');
});

test('next.config sends the policy, DENY framing, and no X-Powered-By', async () => {
  assert.equal(config.poweredByHeader, false);
  const rules = await config.headers!();
  const all = rules.find((r) => r.source === '/:path*')!;
  const get = (k: string) => all.headers.find((h) => h.key === k)?.value;
  assert.equal(get('X-Frame-Options'), 'DENY');
  assert.match(get('Content-Security-Policy')!, /frame-ancestors 'none'/);
  assert.equal(get('Strict-Transport-Security'), 'max-age=63072000; includeSubDomains; preload');
  assert.equal(get('Cross-Origin-Opener-Policy'), 'same-origin-allow-popups');
  const sermons = rules.find((r) => r.source === '/backoffice/sermons/:path*')!;
  assert.match(sermons.headers[0].value, /'wasm-unsafe-eval'/);
  assert.ok(rules.indexOf(sermons) > rules.indexOf(all), 'the sermon policy comes later, so it wins');
  // The ffmpeg worker gets its CSP from its own response, so its files need the same allowance.
  const ffmpeg = rules.find((r) => r.source === '/ffmpeg/:path*')!;
  assert.match(ffmpeg.headers[0].value, /'wasm-unsafe-eval'/);
  assert.ok(rules.indexOf(ffmpeg) > rules.indexOf(all));
  const studio = rules.find((r) => r.source === '/studio/:path*')!;
  assert.equal(studio.headers[0].value, STUDIO_CSP);
  assert.equal(studio.headers.find((h) => h.key === 'X-Robots-Tag')?.value, 'noindex, nofollow', 'the Studio is never indexed');
  const programmes = rules.find((r) => r.source === '/backoffice/programmes/:path*')!;
  assert.match(programmes.headers[0].value, /'wasm-unsafe-eval'/, 'sermon slots on a programme use the same audio upload');
  assert.match(STUDIO_CSP, /frame-ancestors 'none'/);
});

test('Supabase: only the project’s own host, never *.supabase.co (Group 9 A4)', () => {
  assert.equal(supabaseOrigin('https://abcd1234.supabase.co/'), 'https://abcd1234.supabase.co');
  assert.equal(supabaseOrigin('not a url'), null);
  assert.equal(supabaseOrigin(undefined), null);
  const csp = contentSecurityPolicy({ supabase: 'https://abcd1234.supabase.co' });
  assert.ok(!csp.includes('*.supabase.co'));
  for (const d of ['connect-src', 'img-src', 'form-action']) assert.ok(directive(csp, d).includes('https://abcd1234.supabase.co'), d);
  assert.ok(!contentSecurityPolicy().includes('supabase'), 'no Supabase host when none is set');
});
