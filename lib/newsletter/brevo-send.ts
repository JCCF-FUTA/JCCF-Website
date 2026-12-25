import 'server-only';
import { newsletterConfig } from './config';

/**
 * Brevo transactional API: one call per batch, one recipient per message version.
 *
 * Every person's email is finished HERE, before it leaves: the {{params.…}} placeholders the renderer
 * writes (unsubscribe link, reason, names) are filled with that person's values and sent as the version's
 * own htmlContent/textContent/subject. Brevo never fills anything, so no placeholder can reach an inbox;
 * a send that would still contain "{{" is refused.
 * Limits (Brevo docs, checked Dec 2026): at most 2,000 recipients per call, 99 per version (we use 1);
 * per-version htmlContent is allowed when a global htmlContent is sent; headers can't be set per version,
 * and standard headers such as List-Unsubscribe aren't accepted, so the unsubscribe and "Manage your
 * emails" links live in the email footer. scheduledAt: up to 72 hours ahead, may run up to 5 minutes late.
 */
export const MAX_VERSIONS_PER_CALL = 50;

/** One person. params: their values for the placeholders. subject: their own subject line, else the shared one. */
export type Version = { email: string; name?: string | null; params: Record<string, string>; subject?: string };

const PLACEHOLDER = /\{\{\s*(?:params\.([a-z_]+)|(first_name|full_name|unsubscribe_link|manage_url|unsubscribe_url|review_link|sender_name|programme|year|date_without_year|count_changed|list_items))\s*\}\}/g;
/** Fill the standard merge tags with this recipient's values. Unknown tags are left visible for the send guard. */
export const fillPlaceholders = (s: string, params: Record<string, string>) => s.replace(PLACEHOLDER, (token, paramsName: string | undefined, plainName: string | undefined) => {
  const k = paramsName ?? plainName;
  if (!k) return token;
  if (k === 'first_name') return params[k] || 'Friend';
  return Object.hasOwn(params, k) ? params[k] : token;
});
/** Does anything that looks like a template placeholder remain? */
export const hasPlaceholder = (s: string) => s.includes('{{');
export type SendResult =
  | { ok: true; messageIds: string[] }
  | { ok: false; error: string; retryable: boolean };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function brevoSend({ subject, html, text, versions, tags, scheduledAt, batchId, replyTo }: { subject: string; html: string; text: string; versions: Version[]; tags?: string[]; scheduledAt?: string; batchId?: string; replyTo?: string }): Promise<SendResult> {
  const key = process.env.BREVO_API_KEY;
  if (!key) return { ok: false, error: 'Brevo isn’t connected (BREVO_API_KEY is missing).', retryable: false };
  if (!versions.length) return { ok: true, messageIds: [] };
  if (versions.length > MAX_VERSIONS_PER_CALL) return { ok: false, error: `Too many recipients in one call (${versions.length}).`, retryable: false };
  const cfg = newsletterConfig();
  const finished = versions.map((v) => ({
    to: [{ email: v.email, ...(v.name ? { name: v.name } : {}) }],
    subject: fillPlaceholders(v.subject ?? subject, v.params),
    htmlContent: fillPlaceholders(html, v.params),
    textContent: fillPlaceholders(text, v.params),
  }));
  // The shared copy Brevo requires alongside per-person content; nobody receives it as it is.
  const shared = { subject: fillPlaceholders(subject, {}), htmlContent: fillPlaceholders(html, {}), textContent: fillPlaceholders(text, {}) };
  if ([shared, ...finished].some((m) => hasPlaceholder(m.subject) || hasPlaceholder(m.htmlContent) || hasPlaceholder(m.textContent))) {
    return { ok: false, error: 'The email still contains a {{…}} placeholder, so it wasn’t sent.', retryable: false };
  }
  const body = JSON.stringify({
    sender: { name: cfg.fromName, email: cfg.fromEmail },
    replyTo: { email: replyTo || cfg.replyTo },
    ...shared,
    messageVersions: finished,
    ...(tags?.length ? { tags } : {}),
    // Brevo holds the emails and sends them at this UTC time (up to 72 hours ahead).
    ...(scheduledAt ? { scheduledAt: new Date(scheduledAt).toISOString() } : {}),
    // Lets a scheduled send be cancelled (DELETE /v3/smtp/email/{batchId}).
    ...(batchId ? { batchId } : {}),
  });

  // Retry rate limits and server errors with backoff; anything else is our mistake or a setup problem.
  for (let attempt = 1; ; attempt++) {
    let res: Response;
    try {
      res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
        body,
        signal: AbortSignal.timeout(30_000),
      });
    } catch (err) {
      // Not retried here (Brevo may have accepted it). The batch goes back in the queue for the next run;
      // in the rare case Brevo did accept it, those people get the email twice rather than not at all.
      return { ok: false, error: `Couldn’t reach Brevo: ${err instanceof Error ? err.message : 'network error'}`, retryable: true };
    }
    if (res.ok) {
      const json = (await res.json().catch(() => ({}))) as { messageId?: string; messageIds?: string[] };
      // Stored without the <> Brevo puts around them, to match its webhooks' "message-id".
      const ids = json.messageIds ?? (json.messageId ? [json.messageId] : []);
      return { ok: true, messageIds: ids.map((id) => id.replace(/^<|>$/g, '')) };
    }
    const detail = (await res.text().catch(() => '')).slice(0, 300);
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt >= 3) return { ok: false, error: `Brevo said ${res.status}: ${detail || res.statusText}`, retryable };
    const after = Number(res.headers.get('retry-after'));
    await sleep(Number.isFinite(after) && after > 0 ? Math.min(after, 20) * 1000 : attempt * 3000);
  }
}
