import 'server-only';
import { Body, Head, Html, Preview, render } from '@react-email/components';
import { SITE } from '@/lib/site';
import { fileExt, fileLabel, fileSize, OFFICES, REASON_TEXT, safeUrl, youtubeThumb, type Attachment, type DocNode, type Draft, type Mark } from './content';
import { FIRST_NAME_PARAM, FULL_NAME_PARAM, nameParams, nameTokensToParams } from './personalise';
import { fillMergeTags, normalizeMergeTags } from '@/lib/email-templates/merge-tags';

/**
 * Turns a campaign (TipTap JSON + template fields) into email HTML and plain text, matching
 * email-templates.html: tables, inline styles, 600px wide, readable from 320px, bulletproof buttons.
 * Only this renderer writes email HTML: there is no raw-HTML block in the editor.
 *
 * Per-recipient values are Brevo params, filled in by Brevo for each person:
 *   {{params.unsubscribe_url}}  their own unsubscribe link
 *   {{params.reason}}           "You're getting this because…" (depends on the audience they came from)
 *   {{params.first_name}}       from [First name] in the text ("friend" when we have no name)
 *   {{params.full_name}}        from [Full name]
 */

export const UNSUBSCRIBE_PARAM = '{{params.unsubscribe_url}}';
export const REASON_PARAM = '{{params.reason}}';

// Exactly the template's values.
export const DISPLAY = "Anton,Impact,'Arial Narrow Bold',sans-serif";
export const TEXT = "'Plus Jakarta Sans',Arial,sans-serif";
export const C = {
  page: '#f3eeed', ink: '#1f1a1a', muted: '#504443', red: '#c8102e', redOnDark: '#e32b3e', dark: '#0a0a0a',
  white: '#ffffff', grey: '#b8b8b8', lightGrey: '#d9d9d9', footGrey: '#8f8f8f', pale: '#fff4f3', line: '#e3d6d5',
  rule: '#eeeeee', letterMuted: '#6b5f5e', unsubOnDark: '#ff535b', darkRule: '#262626',
};
const FONTS = 'https://fonts.googleapis.com/css2?family=Anton&family=Plus+Jakarta+Sans:wght@400;600;700&display=swap';

export type Socials = { youtube?: string; instagram?: string; whatsapp?: string };
type Tone = 'light' | 'dark';

/** Preserve merge tags for the send-time filler; protect Liquid control syntax in human-written copy. */
export const clean = (s: string) => {
  const tags: string[] = [];
  const normalized = normalizeMergeTags(s).replace(/\{\{[^{}]*\}\}/g, (tag) => `\uE000${tags.push(tag) - 1}\uE001`);
  return normalized
    .replace(/\{\{/g, '{​{')
    .replace(/\{%/g, '{​%')
    .replace(/%\}/g, '%​}')
    .replace(/\}\}/g, '}​}')
    .replace(/\uE000(\d+)\uE001/g, (_match, index: string) => tags[Number(index)]);
};
/** Typed text that may greet the reader: escaped, then [First name] / [Full name] become Brevo params. */
const say = (s: string) => nameTokensToParams(clean(s));

/**
 * Sermon thumbnail as a 16:9 JPG. Through Cloudinary "fetch" when it's set up (crops YouTube's black bars);
 * otherwise YouTube's own image. Cloudinary must allow fetched URLs (SETUP.md §8).
 */
function sermonThumb(id: string) {
  const yt = youtubeThumb(id);
  const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  return cloud ? `https://res.cloudinary.com/${encodeURIComponent(cloud)}/image/fetch/c_fill,ar_16:9,w_640,q_auto,f_jpg/${yt}` : yt;
}

const dateLong = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
const monthYear = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', month: 'long', year: 'numeric' }).format(d);

// ───────────── Inline content ─────────────

function Inline({ nodes, tone }: { nodes?: DocNode[]; tone: Tone }) {
  return (
    <>
      {(nodes ?? []).map((n, i) => {
        if (n.type === 'hardBreak') return <br key={i} />;
        if (n.type !== 'text' || !n.text) return null;
        let el: React.ReactNode = say(n.text);
        for (const m of n.marks ?? []) el = wrapMark(m, el, tone);
        return <span key={i}>{el}</span>;
      })}
    </>
  );
}

function wrapMark(m: Mark, el: React.ReactNode, tone: Tone): React.ReactNode {
  switch (m.type) {
    case 'bold': return <strong>{el}</strong>;
    case 'italic': return <em>{el}</em>;
    case 'underline': return <u>{el}</u>;
    case 'link': {
      const href = safeUrl(m.attrs?.href);
      return href ? <a href={href} style={{ color: tone === 'dark' ? C.white : C.red, textDecoration: 'underline' }}>{el}</a> : el;
    }
    default: return el;
  }
}

// ───────────── Blocks ─────────────

const row = (pad: string, children: React.ReactNode, extra: React.CSSProperties = {}) => (
  <tr><td style={{ padding: pad, ...extra }}>{children}</td></tr>
);

export function PillButton({ label, href, tone }: { label: string; href: string; tone: Tone }) {
  const bg = tone === 'dark' ? C.white : C.red;
  const fg = tone === 'dark' ? C.dark : C.white;
  return (
    <table role="presentation" cellPadding={0} cellSpacing={0} border={0}>
      <tbody><tr>
        <td align="center" {...{ bgcolor: bg }} style={{ borderRadius: 999 }}>
          <a href={href} style={{ display: 'inline-block', padding: '14px 28px', fontFamily: TEXT, fontSize: 15, lineHeight: '20px', fontWeight: 700, color: fg, textDecoration: 'none', borderRadius: 999 }}>{clean(label)}</a>
        </td>
      </tr></tbody>
    </table>
  );
}

function Block({ n, tone, x }: { n: DocNode; tone: Tone; x: number }) {
  const ink = tone === 'dark' ? C.lightGrey : C.ink;
  const head = tone === 'dark' ? C.white : C.ink;
  const pad = (top: number, bottom: number) => `${top}px ${x}px ${bottom}px`;
  const text: React.CSSProperties = { fontFamily: TEXT, fontSize: 16, lineHeight: '26px', color: ink };

  switch (n.type) {
    case 'paragraph':
      if (!n.content?.length) return null; // blank lines: spacing comes from the layout
      return row(pad(0, 16), <Inline nodes={n.content} tone={tone} />, text);
    case 'heading': {
      const h2 = (n.attrs?.level ?? 2) === 2;
      return row(pad(h2 ? 20 : 12, 12), (
        <div style={{ fontFamily: DISPLAY, fontSize: h2 ? 24 : 20, lineHeight: h2 ? '28px' : '24px', color: head, textTransform: 'uppercase', fontWeight: 400 }}>
          <Inline nodes={n.content} tone={tone} />
        </div>
      ));
    }
    case 'bulletList':
    case 'orderedList': {
      const List = n.type === 'bulletList' ? 'ul' : 'ol';
      return row(pad(0, 16), (
        <List style={{ margin: 0, padding: '0 0 0 22px' }}>
          {(n.content ?? []).map((li, i) => (
            <li key={i} style={{ margin: '0 0 6px' }}>
              {(li.content ?? []).map((p, j) => p.type === 'paragraph' ? <span key={j}>{j > 0 && <br />}<Inline nodes={p.content} tone={tone} /></span> : null)}
            </li>
          ))}
        </List>
      ), text);
    }
    case 'blockquote':
      return row(pad(4, 20), (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0}><tbody><tr>
          <td style={{ borderLeft: `3px solid ${tone === 'dark' ? C.darkRule : C.line}`, padding: '2px 0 2px 16px', fontFamily: TEXT, fontSize: 16, lineHeight: '26px', color: tone === 'dark' ? C.lightGrey : C.muted }}>
            {(n.content ?? []).map((p, i) => <div key={i} style={{ paddingBottom: i < (n.content?.length ?? 0) - 1 ? 12 : 0 }}><Inline nodes={p.content} tone={tone} /></div>)}
          </td>
        </tr></tbody></table>
      ));
    case 'horizontalRule':
      return row(pad(8, 24), <div style={{ borderTop: `1px solid ${tone === 'dark' ? C.darkRule : C.rule}`, fontSize: 0, lineHeight: 0 }}>&nbsp;</div>);
    case 'image': {
      const src = safeUrl(n.attrs?.src, { image: true });
      if (!src) return null;
      const img = <img src={src} width={600 - 2 * x} alt={clean(String(n.attrs?.alt ?? ''))} style={{ display: 'block', width: '100%', maxWidth: 600 - 2 * x, height: 'auto', border: 0, borderRadius: 16 }} />;
      const href = safeUrl(n.attrs?.href);
      return row(pad(4, 20), href ? <a href={href} style={{ display: 'block', textDecoration: 'none' }}>{img}</a> : img);
    }
    case 'emailButton': {
      const href = safeUrl(n.attrs?.url);
      const label = String(n.attrs?.label ?? '').trim();
      if (!href || !label) return null;
      return row(pad(4, 24), <PillButton label={label} href={href} tone={tone} />);
    }
    case 'scripture': {
      const verse = String(n.attrs?.text ?? '').trim();
      if (!verse) return null;
      return row(pad(12, 24), (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0} style={{ background: C.pale, borderRadius: 16 }}><tbody><tr>
          <td width={4} style={{ background: C.red, borderRadius: '16px 0 0 16px', fontSize: 0, lineHeight: 0 }}>&nbsp;</td>
          <td style={{ padding: '20px 22px' }}>
            <div style={{ fontFamily: DISPLAY, fontSize: 22, lineHeight: '28px', color: C.ink, textTransform: 'uppercase' }}>“{clean(verse.replace(/^["“]|["”]$/g, ''))}”</div>
            {n.attrs?.reference ? <div style={{ fontFamily: TEXT, fontSize: 13, lineHeight: '18px', color: C.muted, paddingTop: 8, fontWeight: 600 }}>{clean(String(n.attrs.reference))}</div> : null}
          </td>
        </tr></tbody></table>
      ));
    }
    case 'programmeCard': {
      const a = n.attrs ?? {};
      const href = safeUrl(a.url);
      if (!a.title) return null;
      return row(pad(0, 12), (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0} style={{ border: `1px solid ${tone === 'dark' ? C.darkRule : C.line}`, borderRadius: 16 }}><tbody><tr>
          <td width={84} valign="top" style={{ padding: '16px 0 16px 16px' }}>
            <table role="presentation" cellPadding={0} cellSpacing={0} border={0} style={{ background: C.red, borderRadius: 12 }}><tbody><tr>
              <td align="center" style={{ width: 68, padding: '10px 0' }}>
                <div style={{ fontFamily: DISPLAY, fontSize: 28, lineHeight: '30px', color: C.white }}>{clean(String(a.day ?? ''))}</div>
                <div style={{ fontFamily: TEXT, fontSize: 11, lineHeight: '14px', letterSpacing: '1px', color: C.white, textTransform: 'uppercase', fontWeight: 700 }}>{clean(String(a.month ?? ''))}</div>
              </td>
            </tr></tbody></table>
          </td>
          <td valign="top" style={{ padding: '16px 16px 16px 14px', fontFamily: TEXT }}>
            <div style={{ fontSize: 17, lineHeight: '24px', fontWeight: 700, color: tone === 'dark' ? C.white : C.ink }}>{clean(String(a.title))}</div>
            {a.line ? <div style={{ fontSize: 14, lineHeight: '21px', color: tone === 'dark' ? C.grey : C.muted, paddingTop: 2 }}>{clean(String(a.line))}</div> : null}
            {href && <div style={{ paddingTop: 10 }}><a href={href} style={{ fontSize: 14, fontWeight: 700, color: tone === 'dark' ? C.white : C.red, textDecoration: 'none' }}>See details →</a></div>}
          </td>
        </tr></tbody></table>
      ));
    }
    case 'sermonCard': {
      const a = n.attrs ?? {};
      const href = safeUrl(a.url);
      const audio = safeUrl(a.audioUrl);
      const id = /^[\w-]{6,20}$/.test(String(a.youtubeId ?? '')) ? String(a.youtubeId) : '';
      if (!a.title) return null;
      const title = clean(String(a.title));
      const link = { color: tone === 'dark' ? C.white : C.red, fontWeight: 700, textDecoration: 'none' } as const;
      const thumb = id && (
        <img src={sermonThumb(id)} width={600 - 2 * x} alt={`Watch: ${title}`} style={{ display: 'block', width: '100%', maxWidth: 600 - 2 * x, height: 'auto', border: 0, borderRadius: 16 }} />
      );
      return (
        <>
          {thumb && row(pad(0, 8), href ? <a href={href} style={{ display: 'block', textDecoration: 'none' }}>{thumb}</a> : thumb)}
          {row(pad(4, 20), (
            <>
              <div style={{ fontSize: 17, lineHeight: '24px', fontWeight: 700, color: tone === 'dark' ? C.white : C.ink }}>{title}</div>
              {(a.preacher || a.duration) ? <div style={{ fontSize: 14, lineHeight: '21px', color: tone === 'dark' ? C.grey : C.muted, paddingTop: 2 }}>{clean([a.preacher, a.duration].filter(Boolean).join(' · '))}</div> : null}
              {(href || audio) && (
                <div style={{ fontSize: 14, lineHeight: '21px', paddingTop: 6 }}>
                  {href && <a href={href} style={link}>▶&nbsp;Watch</a>}
                  {href && audio && <span style={{ color: tone === 'dark' ? C.grey : C.muted }}> · </span>}
                  {audio && <a href={audio} style={link}>Listen to audio</a>}
                </div>
              )}
            </>
          ), { fontFamily: TEXT })}
        </>
      );
    }
    case 'giveBlock':
      return (
        <>
          {row(pad(12, 8), 'Your giving funds combined programmes, welfare and outreach on campus.', text)}
          {row(pad(4, 24), <PillButton label="Give to the Household" href={`${SITE.url}/give`} tone={tone} />)}
        </>
      );
    default:
      return null;
  }
}

function Blocks({ doc, tone, x = 28 }: { doc: DocNode; tone: Tone; x?: number }) {
  return <>{(doc.content ?? []).map((n, i) => <Block key={i} n={n} tone={tone} x={x} />)}</>;
}

/** Attached files: one bordered row each with the type, name, size and a Download link. */
function Files({ files, tone, x = 28 }: { files?: Attachment[]; tone: Tone; x?: number }) {
  const list = (files ?? []).filter((f) => safeUrl(f.url, { image: true }));
  if (!list.length) return null;
  const dark = tone === 'dark';
  return (
    <>
      {row(`8px ${x}px 8px`, 'Attached', { fontFamily: TEXT, fontSize: 12, lineHeight: '16px', letterSpacing: '1.5px', textTransform: 'uppercase', fontWeight: 700, color: dark ? C.grey : C.muted })}
      {list.map((f, i) => row(`0 ${x}px ${i === list.length - 1 ? 24 : 8}px`, (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0} style={{ border: `1px solid ${dark ? C.darkRule : C.line}`, borderRadius: 12 }}><tbody><tr>
          <td width={52} valign="middle" className="no-text" style={{ padding: '12px 0 12px 14px' }}>
            <div style={{ width: 44, padding: '9px 0', borderRadius: 8, background: dark ? C.darkRule : C.pale, textAlign: 'center', fontFamily: TEXT, fontSize: 11, lineHeight: '14px', fontWeight: 700, letterSpacing: '.5px', color: dark ? C.white : C.red, textTransform: 'uppercase' }}>
              {(fileExt(f.name) || 'file').slice(0, 4)}
            </div>
          </td>
          <td valign="middle" style={{ padding: '12px 12px', fontFamily: TEXT }}>
            <a href={f.url} style={{ fontSize: 15, lineHeight: '21px', fontWeight: 700, color: dark ? C.white : C.ink, textDecoration: 'none', wordBreak: 'break-word' }}>{clean(f.name)}</a>
            <div style={{ fontSize: 13, lineHeight: '18px', color: dark ? C.grey : C.muted }}>{fileLabel(f.name)}{f.size ? ` · ${fileSize(f.size)}` : ''}</div>
          </td>
          <td align="right" valign="middle" className="no-text" style={{ padding: '12px 16px 12px 0', fontFamily: TEXT, whiteSpace: 'nowrap' }}>
            <a href={f.url} style={{ fontSize: 14, lineHeight: '20px', fontWeight: 700, color: dark ? C.white : C.red, textDecoration: 'underline' }}>Download</a>
          </td>
        </tr></tbody></table>
      ), {}))}
    </>
  );
}

// ───────────── Shell ─────────────

export function Shell({ preheader, lang = 'en', bg, children }: { preheader: string; lang?: string; bg: string; children: React.ReactNode }) {
  return (
    <Html lang={lang}>
      <Head>
        <meta name="color-scheme" content="light" />
        <meta name="supported-color-schemes" content="light" />
        <link href={FONTS} rel="stylesheet" />
      </Head>
      <Body style={{ margin: 0, padding: 0, background: C.page }}>
        {preheader && <Preview>{say(preheader)}</Preview>}
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0} style={{ background: C.page }}>
          <tbody><tr><td align="center" style={{ padding: 0 }}>
            <table role="presentation" width={600} cellPadding={0} cellSpacing={0} border={0} style={{ width: '100%', maxWidth: 600, background: bg }}>
              <tbody>{children}</tbody>
            </table>
          </td></tr></tbody>
        </table>
      </Body>
    </Html>
  );
}

/** The round JCCF badge, then "JCCF FUTA". A PNG from the website (Outlook can't show WebP), 160px for sharp phones. */
const LOGO = `${SITE.url}/brand/jccf-logo-160.png`;
export const Wordmark = ({ size, color }: { size: number; color: string }) => {
  const logo = Math.round(size * 1.7);
  return (
    <table role="presentation" cellPadding={0} cellSpacing={0} border={0}><tbody><tr>
      <td valign="middle" style={{ paddingRight: Math.round(size * 0.45), lineHeight: 0 }}>
        <img src={LOGO} width={logo} height={logo} alt="" style={{ display: 'block', width: logo, height: logo, border: 0 }} />
      </td>
      <td valign="middle" style={{ fontFamily: DISPLAY, fontSize: size, lineHeight: `${size + 2}px`, letterSpacing: '.5px', color, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>JCCF&nbsp;FUTA</td>
    </tr></tbody></table>
  );
};

const Unsubscribe = ({ color }: { color: string }) => <a href={UNSUBSCRIBE_PARAM} style={{ color, textDecoration: 'underline' }}>Unsubscribe</a>;

// ───────────── The three templates ─────────────

function Newsletter({ d, date, socials }: { d: Draft; date: Date; socials: Socials }) {
  const hero = d.content.hero;
  const heroImg = safeUrl(hero?.imageUrl, { image: true });
  const links = [
    { href: SITE.url, label: 'jccffuta.org' },
    socials.youtube && { href: socials.youtube, label: 'YouTube' },
    socials.instagram && { href: socials.instagram, label: 'Instagram' },
    socials.whatsapp && { href: socials.whatsapp, label: 'WhatsApp' },
  ].filter(Boolean) as { href: string; label: string }[];
  return (
    <Shell preheader={d.preheader} bg={C.white}>
      <tr><td style={{ background: C.dark, padding: hero?.headline ? '22px 28px' : '22px 28px 24px' }}>
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0}><tbody><tr>
          <td><Wordmark size={22} color={C.white} /></td>
          <td align="right" style={{ fontFamily: TEXT, fontSize: 12, lineHeight: '16px', color: C.grey }}>Newsletter · {monthYear(date)}</td>
        </tr></tbody></table>
      </td></tr>
      {hero?.headline ? (
        <tr><td style={{ background: C.dark, padding: '8px 28px 32px' }}>
          <div style={{ fontFamily: DISPLAY, fontSize: 40, lineHeight: '42px', color: C.white, textTransform: 'uppercase' }}>
            {say(hero.headline)}
            {hero.highlight && <><br /><span style={{ color: C.redOnDark }}>{say(hero.highlight)}</span></>}
          </div>
          {hero.subline && <div style={{ fontFamily: TEXT, fontSize: 16, lineHeight: '24px', color: C.lightGrey, paddingTop: 14 }}>{say(hero.subline)}</div>}
        </td></tr>
      ) : null}
      {heroImg && (
        <tr><td style={{ padding: 0 }}>
          <img src={heroImg} width={600} alt={clean(hero?.imageAlt ?? '')} style={{ display: 'block', width: '100%', height: 'auto', border: 0 }} />
        </td></tr>
      )}
      <tr><td style={{ height: 32, fontSize: 0, lineHeight: 0 }}>&nbsp;</td></tr>
      <Blocks doc={d.content.doc} tone="light" />
      <Files files={d.content.files} tone="light" />
      <tr><td style={{ padding: '8px 28px 32px', fontFamily: TEXT, fontSize: 15, lineHeight: '23px', color: C.ink }}>
        <div style={{ borderTop: `1px solid ${C.rule}`, paddingTop: 24 }}>
          In His service,<br /><strong>{d.signatureOffice === 'Household President' || d.signatureOffice === 'General Secretary' || d.signatureOffice === 'PRO' ? `The ${d.signatureOffice}` : 'The Household Executive'}</strong><br />
          <span style={{ color: C.muted }}>Joint Christian Campus Fellowship, FUTA</span>
        </div>
      </td></tr>
      <tr><td style={{ background: C.dark, padding: 28, fontFamily: TEXT, fontSize: 13, lineHeight: '20px', color: C.grey }}>
        <Wordmark size={18} color={C.white} />
        <div style={{ paddingTop: 8 }}>{SITE.fullName}, {SITE.institution}</div>
        <div style={{ paddingTop: 12 }}>
          {links.map((l, i) => <span key={l.label}>{i > 0 && <>&nbsp;·&nbsp;</>}<a href={l.href} style={{ color: C.white, textDecoration: 'underline' }}>{l.label}</a></span>)}
        </div>
        <div style={{ paddingTop: 16, color: C.footGrey }}>{REASON_PARAM} <Unsubscribe color={C.unsubOnDark} /></div>
      </td></tr>
    </Shell>
  );
}

function Letter({ d, date }: { d: Draft; date: Date }) {
  const office = d.signatureOffice ?? OFFICES[3];
  return (
    <Shell preheader={d.preheader} bg={C.white}>
      <tr><td style={{ padding: '28px 32px 0' }}>
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0}><tbody><tr>
          <td><Wordmark size={20} color={C.ink} /></td>
          <td align="right" style={{ fontFamily: TEXT, fontSize: 13, lineHeight: '18px', color: C.muted }}>{dateLong(date)}</td>
        </tr></tbody></table>
        <div style={{ height: 3, width: 48, background: C.red, marginTop: 14, fontSize: 0, lineHeight: 0 }}>&nbsp;</div>
      </td></tr>
      <tr><td style={{ height: 28, fontSize: 0, lineHeight: 0 }}>&nbsp;</td></tr>
      <Blocks doc={d.content.doc} tone="light" x={32} />
      <Files files={d.content.files} tone="light" x={32} />
      <tr><td style={{ padding: '8px 32px 36px', fontFamily: TEXT, fontSize: 16, lineHeight: '24px', color: C.ink }}>
        Yours in Christ,<br /><br />
        {d.content.signerName ? <><strong>{clean(d.content.signerName)}</strong><br /></> : null}
        <span style={{ color: C.muted, fontSize: 14 }}>{office === 'Household Executive' ? 'The Household Executive' : office}, JCCF FUTA</span>
      </td></tr>
      <tr><td style={{ padding: '20px 32px 28px', borderTop: `1px solid ${C.rule}`, fontFamily: TEXT, fontSize: 13, lineHeight: '20px', color: C.letterMuted }}>
        Reply to this email to reach the Household Executive. <a href={SITE.url} style={{ color: C.red, textDecoration: 'underline' }}>jccffuta.org</a><br />
        {REASON_PARAM} <Unsubscribe color={C.letterMuted} />
      </td></tr>
    </Shell>
  );
}

function AnnouncementEmail({ d, date, socials }: { d: Draft; date: Date; socials: Socials }) {
  const a = d.content.announcement!;
  const button = safeUrl(a.buttonUrl);
  const heroImg = safeUrl(a.imageUrl, { image: true });
  const links = [
    { href: SITE.url, label: 'jccffuta.org' },
    socials.youtube && { href: socials.youtube, label: 'YouTube' },
    socials.instagram && { href: socials.instagram, label: 'Instagram' },
    socials.whatsapp && { href: socials.whatsapp, label: 'WhatsApp' },
  ].filter(Boolean) as { href: string; label: string }[];
  const rows = [['Time', a.time], ['Venue', a.venue], ['Live', a.live]].filter(([, v]) => v?.trim());
  return (
    <Shell preheader={d.preheader} bg={C.white}>
      <tr><td style={{ background: C.dark, padding: '22px 28px' }}>
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0}><tbody><tr>
          <td><Wordmark size={22} color={C.white} /></td>
          <td align="right" style={{ fontFamily: TEXT, fontSize: 12, lineHeight: '16px', color: C.grey }}>Announcement · {dateLong(date)}</td>
        </tr></tbody></table>
      </td></tr>
      <tr><td style={{ background: C.dark, padding: '8px 28px 32px' }}>
        <div style={{ fontFamily: DISPLAY, fontSize: 40, lineHeight: '42px', color: C.white, textTransform: 'uppercase' }}>
          {say(a.title)}{a.highlight?.trim() && <><br /><span style={{ color: C.redOnDark }}>{say(a.highlight)}</span></>}
        </div>
        {a.subline?.trim() && <div style={{ fontFamily: TEXT, fontSize: 16, lineHeight: '24px', color: C.lightGrey, paddingTop: 14 }}>{say(a.subline)}</div>}
      </td></tr>
      {heroImg && <tr><td style={{ padding: 0 }}><img src={heroImg} width={600} alt={clean(a.imageAlt ?? '')} style={{ display: 'block', width: '100%', height: 'auto', border: 0 }} /></td></tr>}
      {(a.date || a.weekday || rows.length > 0) && (
        <tr><td style={{ padding: '24px 28px 4px' }}>
          <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0} style={{ fontFamily: TEXT, fontSize: 15, lineHeight: '23px', color: C.ink, background: C.page, borderRadius: 16 }}>
            <tbody><tr><td style={{ padding: '14px 18px', borderBottom: `1px solid ${C.line}` }}>
              {a.weekday && <span style={{ display: 'block', color: C.muted, fontSize: 12, lineHeight: '17px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px' }}>{clean(a.weekday)}</span>}
              <strong style={{ display: 'block', fontFamily: DISPLAY, fontSize: 32, lineHeight: '36px', color: C.ink, textTransform: 'uppercase' }}>{clean(a.date)}</strong>
            </td></tr>
            {rows.map(([k, v]) => <tr key={k}><td style={{ padding: '7px 18px', borderBottom: `1px solid ${C.line}` }}><strong style={{ color: C.muted }}>{k}: </strong>{clean(v)}</td></tr>)}
            </tbody>
          </table>
        </td></tr>
      )}
      <tr><td style={{ height: 24, fontSize: 0, lineHeight: 0 }}>&nbsp;</td></tr>
      <Blocks doc={d.content.doc} tone="light" />
      <Files files={d.content.files} tone="light" />
      {button && a.buttonLabel?.trim() && <tr><td style={{ padding: '4px 28px 28px' }}><PillButton label={a.buttonLabel} href={button} tone="light" /></td></tr>}
      <tr><td style={{ padding: '8px 28px 32px', fontFamily: TEXT, fontSize: 15, lineHeight: '23px', color: C.ink }}>
        <div style={{ borderTop: `1px solid ${C.rule}`, paddingTop: 24 }}>
          In His service,<br /><strong>{d.signatureOffice === 'Household President' || d.signatureOffice === 'General Secretary' || d.signatureOffice === 'PRO' ? `The ${d.signatureOffice}` : 'The Household Executive'}</strong><br />
          <span style={{ color: C.muted }}>Joint Christian Campus Fellowship, FUTA</span>
        </div>
      </td></tr>
      <tr><td style={{ background: C.dark, padding: 28, fontFamily: TEXT, fontSize: 13, lineHeight: '20px', color: C.grey }}>
        <Wordmark size={18} color={C.white} />
        <div style={{ paddingTop: 8 }}>{SITE.fullName}, {SITE.institution}</div>
        <div style={{ paddingTop: 12 }}>{links.map((l, i) => <span key={l.label}>{i > 0 && <>&nbsp;·&nbsp;</>}<a href={l.href} style={{ color: C.white, textDecoration: 'underline' }}>{l.label}</a></span>)}</div>
        <div style={{ paddingTop: 16, color: C.footGrey }}>{REASON_PARAM} <Unsubscribe color={C.unsubOnDark} /></div>
      </td></tr>
    </Shell>
  );
}

// ───────────── Public API ─────────────

/** Plain-text version: every table cell is its own block, links shown after their text. */
export const TEXT_OPTIONS = {
  wordwrap: false as const,
  selectors: [
    { selector: 'table', format: 'block' },
    { selector: 'tr', format: 'block' },
    { selector: 'td', format: 'block', options: { leadingLineBreaks: 1, trailingLineBreaks: 1 } },
    { selector: 'div', format: 'block', options: { leadingLineBreaks: 1, trailingLineBreaks: 1 } },
    { selector: 'img', format: 'skip' },
    // Visual-only parts (a file's type badge, its second "Download" link): the text version has the name link.
    { selector: '.no-text', format: 'skip' },
    { selector: 'a', options: { linkBrackets: ['(', ')'], hideLinkHrefIfSameAsText: true } },
  ],
};

export type Rendered = { html: string; text: string };

/** The email as Brevo receives it: {{params.…}} placeholders left in for Brevo to fill per person. */
export async function renderCampaign(d: Draft, { date = new Date(), socials = {} }: { date?: Date; socials?: Socials } = {}): Promise<Rendered> {
  const el = d.template === 'letter' ? <Letter d={d} date={date} />
    : d.template === 'announcement' ? <AnnouncementEmail d={d} date={date} socials={socials} />
    : <Newsletter d={d} date={date} socials={socials} />;
  const [raw, text] = await Promise.all([render(el), render(el, { plainText: true, htmlToTextOptions: TEXT_OPTIONS })]);
  // React adds <link rel="preload"> for every image: meaningless in an email, so it's dropped.
  const html = raw.replace(/<link rel="preload" as="image"[^>]*>/g, '');
  return { html, text: text.replace(/^[\s\u00a0]+$/gm, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() + '\n' };
}

/** Any email element as HTML and plain text, the way renderCampaign does it (for lib/automations/templates). */
export async function renderElement(el: React.ReactElement): Promise<Rendered> {
  const [raw, text] = await Promise.all([render(el), render(el, { plainText: true, htmlToTextOptions: TEXT_OPTIONS })]);
  const html = raw.replace(/<link rel="preload" as="image"[^>]*>/g, '');
  return { html, text: text.replace(/^[\s\u00a0]+$/gm, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() + '\n' };
}

/** Fill the placeholders ourselves (previews in the backoffice, never sent). */
export function fillParams(s: string, p: { unsubscribe_url: string; reason: string; first_name: string; full_name: string; greeting?: string; manage_url?: string }) {
  return fillMergeTags(s, {
    ...p,
    greeting: p.greeting ?? `Dear ${p.first_name},`,
    manage_url: p.manage_url ?? p.unsubscribe_url,
  });
}

/** A sample reader for previews, so [First name] visibly turns into a name. */
export const PREVIEW_NAME = 'Tolu Adeyemi';
export const PREVIEW_PARAMS = { unsubscribe_url: `${SITE.url}/unsubscribe?t=preview`, reason: REASON_TEXT.subscribed, ...nameParams(PREVIEW_NAME) };
