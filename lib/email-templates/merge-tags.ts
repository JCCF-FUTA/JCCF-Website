export type MergeTagValues = Record<string, string | number>;
export const EMAIL_FRIEND = 'Friend';

const TAG = /\{\{\s*((?:params\.)?[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)?)\s*\}\}/gi;
const SPACED_TAG = /\{\s*\{\s*((?:params\.)?[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)?)\s*\}\s*\}/gi;

/** Normalize both {{ tag }} and the editor's broken { {tag} } form. */
export function normalizeMergeTags(value: string) {
  return value
    .replace(SPACED_TAG, (_match, name: string) => `{{${name}}}`)
    .replace(TAG, (_match, name: string) => `{{${name}}}`);
}

function valuesWithAliases(values: MergeTagValues) {
  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) normalized[key.toLowerCase()] = String(value);
  for (const [key, value] of Object.entries(normalized)) {
    if (!key.startsWith('params.')) normalized[`params.${key}`] ??= value;
  }
  return normalized;
}

/** Fill either canonical tags or legacy params.* tags from the same value table. */
export function fillMergeTags(value: string, values: MergeTagValues) {
  const expanded = valuesWithAliases(values);
  return normalizeMergeTags(value).replace(TAG, (token, rawName: string) => {
    const name = rawName.toLowerCase();
    if (name === 'first_name' || name === 'params.first_name') {
      return expanded[name] || expanded.first_name || EMAIL_FRIEND;
    }
    if (Object.hasOwn(expanded, name)) return expanded[name];
    const bareName = name.startsWith('params.') ? name.slice('params.'.length) : name;
    return Object.hasOwn(expanded, bareName) ? expanded[bareName] : token;
  });
}

/** Fill every string in a rich-text document while preserving its shape and non-text values. */
export function fillMergeTagDocument<T>(document: T, values: MergeTagValues): T {
  if (typeof document === 'string') return fillMergeTags(document, values) as T;
  if (Array.isArray(document)) return document.map((item) => fillMergeTagDocument(item, values)) as T;
  if (!document || typeof document !== 'object') return document;
  return Object.fromEntries(Object.entries(document).map(([key, value]) => [
    key,
    fillMergeTagDocument(value, values),
  ])) as T;
}

/** Return unresolved merge tags, including malformed or still-spaced braces, without unescaping literals. */
export function remainingMergeTags(...parts: string[]) {
  const found = new Set<string>();
  for (const part of parts) {
    const unescaped = part.replace(/\{\u200b[{\%]|[%}]\u200b\}/g, '');
    const normalized = normalizeMergeTags(unescaped);
    for (const match of normalized.matchAll(TAG)) {
      found.add(match[1].toLowerCase());
    }
    const withoutTags = normalized.replace(TAG, '');
    if (/\{\s*\{|\}\s*\}|\{\{|\}\}/.test(withoutTags)) found.add('malformed');
  }
  return [...found];
}