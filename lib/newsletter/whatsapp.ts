import { safeUrl, type DocNode, type Draft, type Mark } from './content';
import { fillNames } from './personalise';

/**
 * "Copy as WhatsApp text": the same message as plain text WhatsApp understands.
 * *bold*, _italic_, line breaks, every link on its own line, no images. Used in the editor and on sent campaigns.
 * It goes to a group, so [First name] / [Full name] become “friends” (“Dear [First name],” → “Dear friends,”).
 */

const SITE = 'https://jccffuta.org';

/** Wrap in WhatsApp markers, keeping the spaces outside: "*word* " not "*word *". */
function wrap(text: string, marker: string) {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!;
  return m[2] ? `${m[1]}${marker}${m[2]}${marker}${m[3]}` : text;
}

/** One paragraph's text, and the links in it (listed after the paragraph). */
function inline(nodes: DocNode[] | undefined, links: string[]) {
  let out = '';
  for (const n of nodes ?? []) {
    if (n.type === 'hardBreak') { out += '\n'; continue; }
    if (n.type !== 'text' || !n.text) continue;
    let t = n.text;
    const marks = (n.marks ?? []) as Mark[];
    if (marks.some((m) => m.type === 'italic')) t = wrap(t, '_');
    if (marks.some((m) => m.type === 'bold')) t = wrap(t, '*');
    const link = marks.find((m) => m.type === 'link');
    const href = link ? safeUrl(link.attrs?.href) : null;
    if (href && !links.includes(href) && href !== n.text.trim()) links.push(href);
    out += t;
  }
  return out;
}

function block(n: DocNode): string {
  const links: string[] = [];
  const withLinks = (s: string) => [s, ...links].filter((x) => x.trim()).join('\n');
  const a = n.attrs ?? {};
  switch (n.type) {
    case 'paragraph': return withLinks(inline(n.content, links));
    case 'heading': return withLinks(wrap(inline(n.content, links).toUpperCase(), '*'));
    case 'bulletList':
    case 'orderedList':
      return withLinks((n.content ?? []).map((li, i) => {
        const text = (li.content ?? []).filter((p) => p.type === 'paragraph').map((p) => inline(p.content, links)).join('\n   ');
        return `${n.type === 'bulletList' ? '•' : `${i + 1}.`} ${text}`;
      }).join('\n'));
    case 'blockquote':
      return withLinks((n.content ?? []).map((p) => `> ${inline(p.content, links)}`).join('\n'));
    case 'horizontalRule': return '———';
    case 'image': return '';
    case 'emailButton': {
      const url = safeUrl(a.url);
      return url && a.label ? `${String(a.label)}:\n${url}` : '';
    }
    case 'scripture':
      return a.text ? `${wrap(`“${String(a.text).replace(/^["“]|["”]$/g, '')}”`, '_')}${a.reference ? `\n— ${String(a.reference)}` : ''}` : '';
    case 'giveBlock':
      return `Your giving funds combined programmes, welfare and outreach on campus.\nGive to the Household:\n${SITE}/give`;
    case 'programmeCard':
      return a.title ? [wrap(String(a.title), '*'), a.line, safeUrl(a.url)].filter(Boolean).join('\n') : '';
    case 'sermonCard': {
      if (!a.title) return '';
      const meta = [a.preacher, a.duration].filter(Boolean).join(' · ');
      const watch = safeUrl(a.url);
      const audio = safeUrl(a.audioUrl);
      return [wrap(String(a.title), '*'), meta, watch && `Watch: ${watch}`, audio && audio !== watch && `Listen: ${audio}`].filter(Boolean).join('\n');
    }
    default: return '';
  }
}

export function toWhatsApp(d: Draft): string {
  const parts: string[] = [];
  if (d.template === 'newsletter') {
    const h = d.content.hero;
    if (h?.headline?.trim()) parts.push(wrap(`${h.headline} ${h.highlight ?? ''}`.trim().toUpperCase(), '*'));
    if (h?.subline?.trim()) parts.push(h.subline.trim());
  }
  if (d.template === 'announcement') {
    const a = d.content.announcement!;
    parts.push([
      a.title && wrap(a.title.toUpperCase(), '*'),
      [a.weekday, a.date].filter(Boolean).join(' '),
      a.time && `Time: ${a.time}`,
      a.venue && `Venue: ${a.venue}`,
      a.live && `Live: ${a.live}`,
    ].filter(Boolean).join('\n'));
  }
  for (const n of d.content.doc.content ?? []) {
    const b = block(n).trim();
    if (b) parts.push(b);
  }
  const files = (d.content.files ?? []).filter((f) => safeUrl(f.url));
  if (files.length) parts.push(['*Attached*', ...files.map((f) => `${f.name}:\n${f.url}`)].join('\n'));
  if (d.template === 'announcement') {
    const a = d.content.announcement!;
    const url = safeUrl(a.buttonUrl);
    if (url && a.buttonLabel) parts.push(`${a.buttonLabel}:\n${url}`);
  } else if (d.template === 'letter') {
    const office = d.signatureOffice ?? 'Household Executive';
    parts.push(['Yours in Christ,', d.content.signerName?.trim(), `${office === 'Household Executive' ? 'The Household Executive' : office}, JCCF FUTA`].filter(Boolean).join('\n'));
  } else {
    const o = d.signatureOffice;
    parts.push(`In His service,\n${o && o !== 'Household Executive' ? `The ${o}` : 'The Household Executive'}\nJCCF FUTA`);
  }
  return `${fillNames(parts.join('\n\n'), null, 'friends').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}
