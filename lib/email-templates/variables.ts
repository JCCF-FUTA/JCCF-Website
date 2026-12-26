import { fillMergeTags, normalizeMergeTags } from './merge-tags';

export const EMAIL_TEMPLATE_VARIABLES = {
  opportunities_digest: ['count_changed', 'list_items', 'review_link'],
  exec_alert_prayer: ['sender_name', 'review_link'],
  exec_alert_counselling: ['sender_name', 'review_link'],
  exec_alert_report: ['sender_name', 'review_link'],
  subscriber_confirm: ['first_name', 'unsubscribe_link'],
  contact_reply: ['first_name'],
  testimony_received: ['first_name'],
  testimony_approved: ['first_name', 'programme'],
  holiday_christmas: ['first_name'],
  holiday_boxingday: ['first_name'],
  holiday_newyear: ['first_name', 'year'],
  birthday_greeting: ['first_name'],
  home_birthday_banner: ['first_name', 'date_without_year'],
} as const;

export type EmailTemplateKey = keyof typeof EMAIL_TEMPLATE_VARIABLES;
export type EmailTemplateVariable<K extends EmailTemplateKey = EmailTemplateKey> = (typeof EMAIL_TEMPLATE_VARIABLES)[K][number];

const VARIABLE = /{{\s*([a-z][a-z0-9_]*)\s*}}/g;

/** Reject undeclared/unknown tokens before a template is saved. Body may be block JSON or plain text. */
export function validateEmailTemplate(key: string, body: unknown, declared: readonly string[]) {
  if (!Object.hasOwn(EMAIL_TEMPLATE_VARIABLES, key)) return { ok: false as const, error: 'Unknown email template key.' };
  const allowed = EMAIL_TEMPLATE_VARIABLES[key as EmailTemplateKey] as readonly string[];
  const forbidden = declared.filter((name) => !allowed.includes(name));
  if (forbidden.length) return { ok: false as const, error: `Variable not allowed for ${key}: ${forbidden.join(', ')}.` };
  const text = normalizeMergeTags(typeof body === 'string' ? body : JSON.stringify(body));
  const found = [...text.matchAll(VARIABLE)].map((m) => m[1]);
  const invalid = found.find((name) => !allowed.includes(name) || !declared.includes(name));
  if (invalid) return { ok: false as const, error: `Variable “${invalid}” is not allowed or has not been declared for ${key}.` };
  return { ok: true as const, variables: [...new Set(found)] };
}

export function fillEmailTemplate(text: string, values: Record<string, string | number>) {
  return fillMergeTags(text, values);
}

/** Read text nodes from the newsletter editor's JSON document (or legacy plain text rows). */
export function emailTemplateText(body: unknown): string {
  if (typeof body === 'string') return normalizeMergeTags(body);
  if (!body || typeof body !== 'object') return '';
  const record = body as Record<string, unknown>;
  if (typeof record.line === 'string') return normalizeMergeTags(record.line);
  if (typeof record.text === 'string') return normalizeMergeTags(record.text);
  const root = (record.doc && typeof record.doc === 'object' ? record.doc : body) as Record<string, unknown>;
  const walk = (node: unknown): string => {
    if (!node || typeof node !== 'object') return '';
    const n = node as Record<string, unknown>;
    if (n.type === 'hardBreak') return '\n';
    if (n.type === 'emailButton') return String((n.attrs as Record<string, unknown> | undefined)?.label ?? '');
    if (typeof n.text === 'string') return n.text;
    const children = Array.isArray(n.content) ? n.content.map(walk) : [];
    return children.join(n.type === 'doc' ? '\n' : '');
  };
  return normalizeMergeTags(walk(root));
}

export const escapeEmailHtml = (value: string) => value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Render the newsletter editor's safe text, marks and basic block nodes for transactional email HTML. */
export function emailTemplateHtml(body: unknown): string {
  if (!body || typeof body !== 'object') return `<p>${escapeEmailHtml(emailTemplateText(body))}</p>`;
  const record = body as Record<string, unknown>;
  if (typeof record.line === 'string' || typeof record.text === 'string') return `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#241b19">${emailTemplateText(body).split('\n').map((p) => `<p style="margin:0 0 16px">${escapeEmailHtml(p) || '&nbsp;'}</p>`).join('')}</div>`;
  const root = (record.doc && typeof record.doc === 'object' ? record.doc : body) as Record<string, unknown>;
  const inline = (node: Record<string, unknown>) => {
    if (node.type === 'hardBreak') return '<br>';
    let value = typeof node.text === 'string' ? escapeEmailHtml(node.text) : Array.isArray(node.content) ? node.content.map((n) => render(n)).join('') : '';
    for (const mark of Array.isArray(node.marks) ? node.marks as Record<string, unknown>[] : []) {
      if (mark.type === 'bold' || mark.type === 'strong') value = `<strong>${value}</strong>`;
      else if (mark.type === 'italic' || mark.type === 'em') value = `<em>${value}</em>`;
      else if (mark.type === 'underline') value = `<span style="text-decoration:underline">${value}</span>`;
      else if (mark.type === 'link') {
        const href = String((mark.attrs as Record<string, unknown> | undefined)?.href ?? '');
        if (/^(https?:|mailto:|tel:)/i.test(href)) value = `<a href="${escapeEmailHtml(href)}">${value}</a>`;
      }
    }
    return value;
  };
  const render = (value: unknown): string => {
    if (!value || typeof value !== 'object') return '';
    const node = value as Record<string, unknown>;
    const children = Array.isArray(node.content) ? node.content.map(render).join('') : '';
    switch (node.type) {
      case 'doc': return children;
      case 'paragraph': return `<p style="margin:0 0 16px">${children || '&nbsp;'}</p>`;
      case 'heading': return `<h2 style="margin:0 0 14px">${children}</h2>`;
      case 'bulletList': return `<ul style="margin:0 0 16px;padding-left:24px">${children}</ul>`;
      case 'orderedList': return `<ol style="margin:0 0 16px;padding-left:24px">${children}</ol>`;
      case 'listItem': return `<li style="margin:0 0 6px">${children}</li>`;
      case 'blockquote': return `<blockquote style="margin:0 0 16px;padding-left:16px;border-left:3px solid #c0161f">${children}</blockquote>`;
      case 'horizontalRule': return '<hr style="border:0;border-top:1px solid #ded8d6;margin:20px 0">';
      case 'image': {
        const attrs = node.attrs as Record<string, unknown> | undefined;
        const src = String(attrs?.src ?? '');
        if (!/^https:\/\//i.test(src)) return '';
        return `<p style="margin:0 0 16px"><img src="${escapeEmailHtml(src)}" alt="${escapeEmailHtml(String(attrs?.alt ?? ''))}" style="display:block;max-width:100%;height:auto"></p>`;
      }
      case 'emailButton': {
        const attrs = node.attrs as Record<string, unknown> | undefined;
        const url = String(attrs?.url ?? '');
        const label = escapeEmailHtml(String(attrs?.label ?? 'Open'));
        if (!/^(https?:|mailto:|tel:)/i.test(url)) return `<p style="margin:0 0 16px">${label}</p>`;
        return `<p style="margin:0 0 16px"><a href="${escapeEmailHtml(url)}" style="display:inline-block;background:#bc0001;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:999px">${label}</a></p>`;
      }
      default: return inline(node);
    }
  };
  return `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#241b19">${render(root)}</div>`;
}
