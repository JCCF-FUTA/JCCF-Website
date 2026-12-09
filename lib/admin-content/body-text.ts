/**
 * Post and recap bodies as plain text, so they can be written in the backoffice (and in a spreadsheet cell)
 * and turned into Sanity's Portable Text — and back, without losing anything the Studio can make.
 *
 *   A blank line starts a new paragraph.            **bold**   *italic*   [a link](https://…)
 *   ## Heading        ### Sub-heading               > A quote
 *   - A bullet        1. A numbered item
 *   [scripture: John 3:16] For God so loved the world…
 *   [quote: Pastor A. B.] A pull quote, shown large.     ([quote] alone when nobody is credited)
 *   [youtube: https://youtu.be/… | What the video is]
 *   [image: image-abc123-1600x900-jpg | What the picture shows | Caption]   (the Add picture button writes this)
 *
 * Pure functions only: safe in the browser and on the server.
 */

type MarkDef = { _key: string; _type: 'link'; href: string };
type Span = { _type: 'span'; _key: string; text: string; marks: string[] };
export type TextBlock = { _type: 'block'; _key: string; style: string; markDefs: MarkDef[]; children: Span[]; listItem?: 'bullet' | 'number'; level?: number };
export type BodyBlock = TextBlock | ({ _type: string; _key: string } & Record<string, unknown>);

export const BODY_HELP = [
  'A blank line starts a new paragraph. **bold**, *italic*, [link text](https://…)',
  '## Heading · ### Sub-heading · > Quote · - Bullet · 1. Numbered',
  '[scripture: John 3:16] the verse · [quote: who said it] a pull quote · [youtube: link | what it is]',
];

const STYLE_PREFIX: Record<string, string> = { h2: '## ', h3: '### ', blockquote: '> ' };
const LINK = /^(https?:|mailto:|tel:)/i;

export function makeKey() {
  return Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
}

/* ───────── text → Portable Text ───────── */

/** Inline marks: **bold**, *italic* (or _italic_), [text](url). */
function inline(text: string, key: () => string): { children: Span[]; markDefs: MarkDef[] } {
  const children: Span[] = [];
  const markDefs: MarkDef[] = [];
  const re = /\*\*(.+?)\*\*|\*(?!\s)(.+?)\*|(?<![\w])_(?!\s)(.+?)_(?![\w])|\[([^\]]+)\]\(((?:https?:|mailto:|tel:)[^)\s]+)\)/g;
  let at = 0;
  const push = (t: string, marks: string[]) => { if (t) children.push({ _type: 'span', _key: key(), text: t, marks }); };
  for (const m of text.matchAll(re)) {
    push(text.slice(at, m.index), []);
    if (m[1] !== undefined) push(m[1], ['strong']);
    else if (m[2] !== undefined) push(m[2], ['em']);
    else if (m[3] !== undefined) push(m[3], ['em']);
    else {
      const def: MarkDef = { _key: key(), _type: 'link', href: m[5] };
      markDefs.push(def);
      // Bold or italic inside the link text
      const inner = inline(m[4], key);
      for (const s of inner.children) children.push({ ...s, marks: [...s.marks, def._key] });
    }
    at = m.index! + m[0].length;
  }
  push(text.slice(at), []);
  if (!children.length) children.push({ _type: 'span', _key: key(), text: '', marks: [] });
  return { children, markDefs };
}

const block = (text: string, style: string, key: () => string, listItem?: 'bullet' | 'number'): TextBlock => ({
  _type: 'block', _key: key(), style, ...inline(text, key), ...(listItem ? { listItem, level: 1 } : {}),
});

/** One "[name: a | b | c] rest" line: the special blocks. */
const SPECIAL = /^\[(scripture|quote|youtube|image)(?::\s*([^\]]*))?\]\s*(.*)$/i;

export function textToBody(text: string, key: () => string = makeKey): BodyBlock[] {
  const out: BodyBlock[] = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let para: string[] = [];
  let quote: string[] = [];
  const flush = () => {
    if (para.length) out.push(block(para.join(' '), 'normal', key));
    if (quote.length) out.push(block(quote.join(' '), 'blockquote', key));
    para = [];
    quote = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) { flush(); continue; }
    const special = line.match(SPECIAL);
    if (special) {
      flush();
      const [, kind, argRaw = '', rest] = special;
      const args = argRaw.split('|').map((s) => s.trim());
      // A verse or quote may run on over the next lines, up to a blank line.
      const more: string[] = [];
      if (/scripture|quote/i.test(kind)) while (i + 1 < lines.length && lines[i + 1].trim() && !SPECIAL.test(lines[i + 1].trim())) more.push(lines[++i].trim());
      const body = [rest, ...more].filter(Boolean).join(' ');
      switch (kind.toLowerCase()) {
        case 'scripture': out.push({ _type: 'scripture', _key: key(), verse: body, reference: args[0] ?? '' }); break;
        case 'quote': out.push({ _type: 'pullQuote', _key: key(), text: body, ...(args[0] ? { attribution: args[0] } : {}) }); break;
        case 'youtube': out.push({ _type: 'youtube', _key: key(), url: args[0] ?? '', title: args[1] || 'Video' }); break;
        case 'image': out.push({ _type: 'image', _key: key(), asset: { _type: 'reference', _ref: args[0] ?? '' }, alt: args[1] ?? '', ...(args[2] ? { caption: args[2] } : {}) }); break;
      }
      continue;
    }
    const h = line.match(/^(#{2,3})\s+(.*)$/);
    if (h) { flush(); out.push(block(h[2], h[1].length === 2 ? 'h2' : 'h3', key)); continue; }
    const li = line.match(/^(?:[-*•]\s+|(\d+)[.)]\s+)(.*)$/);
    if (li) { flush(); out.push(block(li[2], 'normal', key, li[1] ? 'number' : 'bullet')); continue; }
    const q = line.match(/^>\s?(.*)$/);
    if (q) { if (para.length) { out.push(block(para.join(' '), 'normal', key)); para = []; } quote.push(q[1]); continue; }
    if (quote.length) { out.push(block(quote.join(' '), 'blockquote', key)); quote = []; }
    para.push(line);
  }
  flush();
  return out;
}

/* ───────── Portable Text → text ───────── */

function spansToText(b: TextBlock): string {
  const links = new Map((b.markDefs ?? []).map((d) => [d._key, d]));
  let out = '';
  // Consecutive spans in the same link become one [text](url).
  const kids = b.children ?? [];
  for (let i = 0; i < kids.length; i++) {
    const s = kids[i];
    const link = s.marks?.find((m) => links.has(m));
    const fmt = (sp: Span) => {
      let t = sp.text ?? '';
      if (!t) return t;
      if (sp.marks?.includes('em')) t = `*${t}*`;
      if (sp.marks?.includes('strong')) t = `**${t}**`;
      return t;
    };
    if (link) {
      let txt = fmt(s);
      while (i + 1 < kids.length && kids[i + 1].marks?.includes(link)) txt += fmt(kids[++i]);
      out += `[${txt}](${links.get(link)!.href})`;
    } else out += fmt(s);
  }
  return out;
}

/**
 * The text form of a body, and anything in it this form can't hold (other block styles or types, deeper list
 * levels, unknown marks). When `unsupported` isn't empty, edit that body in the Studio instead.
 */
export function bodyToText(body: BodyBlock[] | undefined | null): { text: string; unsupported: string[] } {
  const parts: string[] = [];
  const unsupported = new Set<string>();
  let n = 0;
  let prevList = false;
  let prevKind: string | undefined;
  for (const raw of body ?? []) {
    const b = raw as BodyBlock & Record<string, unknown>;
    let line: string | null = null;
    let isList = false;
    if (b._type === 'block') {
      const tb = b as TextBlock;
      for (const s of tb.children ?? []) for (const m of s.marks ?? []) if (!['strong', 'em'].includes(m) && !(tb.markDefs ?? []).some((d) => d._key === m && d._type === 'link')) unsupported.add('a text style');
      if ((tb.level ?? 1) > 1) unsupported.add('a list inside a list');
      const t = spansToText(tb);
      if (tb.listItem) {
        isList = true;
        n = prevList && prevKind === tb.listItem ? n + 1 : 1;
        prevKind = tb.listItem;
        line = tb.listItem === 'number' ? `${n}. ${t}` : `- ${t}`;
      } else if (tb.style === 'normal' || !tb.style) line = t;
      else if (STYLE_PREFIX[tb.style]) line = STYLE_PREFIX[tb.style] + t;
      else { unsupported.add(`a “${tb.style}” heading`); line = t; }
    } else if (b._type === 'scripture') line = `[scripture: ${String(b.reference ?? '')}] ${String(b.verse ?? '')}`;
    else if (b._type === 'pullQuote') line = `[quote${b.attribution ? `: ${String(b.attribution)}` : ''}] ${String(b.text ?? '')}`;
    else if (b._type === 'youtube') line = `[youtube: ${String(b.url ?? '')} | ${String(b.title ?? '')}]`;
    else if (b._type === 'image') {
      const ref = (b.asset as { _ref?: string } | undefined)?._ref ?? '';
      line = `[image: ${ref} | ${String(b.alt ?? '')}${b.caption ? ` | ${String(b.caption)}` : ''}]`;
    } else unsupported.add(`a “${b._type}” block`);
    if (line === null) continue;
    parts.push(parts.length ? (isList && prevList ? '\n' : '\n\n') + line : line);
    prevList = isList;
  }
  return { text: parts.join(''), unsupported: [...unsupported] };
}

/** Problems a body has that Sanity or the site would trip on. */
export function bodyProblems(body: BodyBlock[], allowed: { postBlocks: boolean }): string[] {
  const out: string[] = [];
  for (const b of body as (BodyBlock & Record<string, unknown>)[]) {
    if (!allowed.postBlocks && ['scripture', 'pullQuote', 'youtube'].includes(b._type)) out.push(`[${b._type === 'pullQuote' ? 'quote' : b._type}] blocks are for blog posts only.`);
    if (b._type === 'scripture' && (!b.verse || !b.reference)) out.push('A [scripture: …] line needs the reference and the verse.');
    if (b._type === 'pullQuote' && !b.text) out.push('A [quote] line needs the quote after it.');
    if (b._type === 'pullQuote' && String(b.text ?? '').length > 240) out.push('Keep pull quotes under 240 characters.');
    if (b._type === 'youtube' && !/^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(String(b.url ?? ''))) out.push('A [youtube: …] line needs a YouTube link.');
    if (b._type === 'image' && !/^image-[a-f0-9]+-\d+x\d+-\w+$/i.test(String((b.asset as { _ref?: string })?._ref ?? ''))) out.push('An [image: …] line has a picture reference that isn’t right. Use the Add picture button.');
    if (b._type === 'image' && !String(b.alt ?? '').trim()) out.push('Every [image: …] needs a description after the first |.');
    if (b._type === 'block') for (const d of (b as TextBlock).markDefs ?? []) if (!LINK.test(d.href)) out.push(`The link “${d.href}” must start with https://`);
  }
  return [...new Set(out)];
}
