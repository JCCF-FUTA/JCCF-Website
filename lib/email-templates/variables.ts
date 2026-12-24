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
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  const found = [...text.matchAll(VARIABLE)].map((m) => m[1]);
  const invalid = found.find((name) => !allowed.includes(name) || !declared.includes(name));
  if (invalid) return { ok: false as const, error: `Variable “${invalid}” is not allowed or has not been declared for ${key}.` };
  return { ok: true as const, variables: [...new Set(found)] };
}

export function fillEmailTemplate(text: string, values: Record<string, string | number>) {
  return text.replace(VARIABLE, (_token, key: string) => String(values[key] ?? ''));
}
