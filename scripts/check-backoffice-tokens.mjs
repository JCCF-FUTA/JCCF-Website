#!/usr/bin/env node
/**
 * Back office token check (DESIGN-BACKOFFICE.md › Tokens), run by `npm run lint`.
 *
 * Under app/backoffice and components/backoffice, styling comes from the back office tokens only. This
 * flags what slips past: raw hex colours, the public site's Material colour and type classes, Tailwind's
 * own radii and shadows, arbitrary radius/shadow values, and plain white/black. backoffice.css is the one
 * file allowed raw values. A line can opt out with a trailing `// tokens-ok: <reason>`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIRS = ['app/backoffice', 'components/backoffice'];
const SKIP = new Set(['app/backoffice/backoffice.css']);

const RULES = [
  { name: 'raw hex colour', re: /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6})\b|-\[#[0-9a-fA-F]{3,8}\]/ },
  { name: 'public colour class (use bo-*)', re: /(?<![\w-])(?:bg|text|border|ring|outline|fill|stroke|divide|decoration|placeholder|accent|caret|from|to|via)-(?:primary|on-primary|secondary|on-secondary|tertiary|on-tertiary|error|on-error|surface|on-surface|outline|inverse|live)(?:-[a-z-]+)?(?:\/\d+)?(?![\w-])/ },
  { name: 'public type class (use text-bo-*)', re: /(?<![\w-])text-(?:display|headline|title|body|label)-(?:lg|md|sm)(?![\w-])/ },
  { name: 'Tailwind radius (use rounded-bo-*)', re: /(?<![\w-])rounded(?:-(?:t|b|l|r|s|e|tl|tr|bl|br|ss|se|es|ee))?(?:-(?:xs|sm|md|lg|xl|2xl|3xl|4xl|full)|-\[[^\]]*\])?(?![\w-])/ },
  { name: 'Tailwind shadow (use shadow-bo-card or shadow-bo-pop)', re: /(?<![\w-])shadow(?:-(?:2xs|xs|sm|md|lg|xl|2xl|inner)|-\[[^\]]*\])?(?![\w-])/ },
  { name: 'plain white/black (use a token)', re: /(?<![\w-])(?:bg|text|border|fill|stroke|from|to)-(?:white|black)(?:\/\d+)?(?![\w-])/ },
];

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(tsx?|css)$/.test(name)) yield p;
  }
}

/** Only look inside string literals and JSX attribute values, so comments and prose don't trip it. */
const strings = (line) => [...line.matchAll(/(["'`])((?:\\.|(?!\1).)*)\1/g)].map((m) => m[2]).join(' ');

const problems = [];
for (const dir of DIRS) {
  for (const file of files(join(ROOT, dir))) {
    const rel = relative(ROOT, file);
    if (SKIP.has(rel)) continue;
    const lines = readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (/tokens-ok:/.test(line) || /^\s*(\*|\/\/|\/\*)/.test(line)) return;
      const text = rel.endsWith('.css') ? line : strings(line);
      for (const r of RULES) {
        const m = text.match(r.re);
        if (m) problems.push(`${rel}:${i + 1}  ${r.name}: ${m[0]}`);
      }
    });
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} back office token problem${problems.length === 1 ? '' : 's'}. See DESIGN-BACKOFFICE.md › Tokens.`);
  process.exit(1);
}
console.log('Back office tokens: no raw colours, radii or shadows outside backoffice.css.');
