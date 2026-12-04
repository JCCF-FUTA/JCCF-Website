import 'server-only';
import { newsletterConfig } from './config';

/**
 * Brevo transactional API: one call per batch, one recipient per message version, so everyone gets
 * their own {{params.unsubscribe_url}} and {{params.reason}}.
 * Limits (Brevo docs, checked Dec 2026): at most 2,000 recipients per call and 99 per version (we use 1);
 * headers can't be set per version and standard headers such as List-Unsubscribe aren't accepted, so
 * the unsubscribe link lives in the email footer.
 */
export const MAX_VERSIONS_PER_CALL = 1000;

/** One person. subject: their own subject line (when it has their name in it), else the shared one. */
export type Version = { email: string; name?: string | null; params: Record<string, string>; subject?: string };
export type SendResult =
  | { ok: true; messageIds: string[] }
  | { ok: false; error: string; retryable: boolean };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function brevoSend({ subject, html, text, versions, tags, scheduledAt }: { subject: string; html: string; text: string; versions: Version[]; tags?: string[]; scheduledAt?: string }): Promise<SendResult> {
  const key = process.env.BREVO_API_KEY;
  if (!key) return { ok: false, error: 'Brevo isn’t connected (BREVO_API_KEY is missing).', retryable: false };
  if (!versions.length) return { ok: true, messageIds: [] };
  if (versions.length > MAX_VERSIONS_PER_CALL) return { ok: false, error: `Too many recipients in one call (${versions.length}).`, retryable: false };
  const cfg = newsletterConfig();
  const body = JSON.stringify({
    sender: { name: cfg.fromName, email: cfg.fromEmail },
    replyTo: { email: cfg.replyTo },
    subject,
    htmlContent: html,
    textContent: text,
    messageVersions: versions.map((v) => ({ to: [{ email: v.email, ...(v.name ? { name: v.name } : {}) }], params: v.params, ...(v.subject && v.subject !== subject ? { subject: v.subject } : {}) })),
    ...(tags?.length ? { tags } : {}),
    // Brevo holds the emails and sends them at this UTC time (a schedule later the same day).
    ...(scheduledAt ? { scheduledAt: new Date(scheduledAt).toISOString() } : {}),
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
