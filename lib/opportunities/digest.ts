import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { executiveAccounts } from '@/lib/email';
import { sendNotification } from '@/lib/notify';
import { SITE } from '@/lib/site';
import { runWatch, worthTelling, type CheckResult } from './watch';
import { renderActiveEmail } from '@/lib/email-templates/render-server';

/**
 * The watcher's part of the daily job: check what's due, then ONE email to the executives (the
 * executives table, through sendNotification: Resend first, Brevo as backup) listing what just opened,
 * what changed, and what now needs checking by hand. No email when nothing did. It goes to the executives
 * in test mode too, like the other alerts to them. Errors are returned, never thrown.
 */
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function digestSubject(t: ReturnType<typeof worthTelling>): string {
  const parts = [t.opened.length ? `${t.opened.length} just opened` : '', t.changed.length ? `${t.changed.length} changed` : '', t.byHand.length ? `${t.byHand.length} to check by hand` : '', t.nextCohort.length ? `${t.nextCohort.length} next cohort found` : ''].filter(Boolean);
  return `Opportunities: ${parts.join(', ')}`;
}

const line = (r: CheckResult, what: string) =>
  `• ${r.title}: ${what}\n  What we saw: ${r.detail}${r.deadlineFound ? `\n  Deadline seen on the page: ${r.deadlineFound} (not copied over: use “Use this date” in the backoffice)` : ''}\n  Official page: ${r.url}\n  In the backoffice: ${SITE.url}/backoffice/scholarships?tab=all&open=${r.id}`;

export function digestText(t: ReturnType<typeof worthTelling>): string {
  return [
    ...t.nextCohort.map((r) => line(r, `Next cohort found: ${r.title}. It is back in To review for approval`)),
    ...t.opened.filter((r) => !r.cohortDetected).map((r) => line(r, 'looks open now')),
    ...t.changed.map((r) => line(r, 'the page changed')),
    ...t.byHand.map((r) => line(r, 'couldn’t be read 3 times in a row: check it by hand')),
    '',
    'Nothing is published by the watcher. Read the official page, then press Publish in the backoffice.',
    `All opportunities: ${SITE.url}/backoffice/scholarships?tab=all`,
    '',
  ].join('\n\n').replace(/\n\n\n+/g, '\n\n');
}

export type WatchStep = { checked: number; opened: number; changed: number; byHand: number; left: number; emailed: boolean; ready: boolean; errors: string[] };

/** `budgetMs`: how long it may keep starting checks (what's left of the daily job's minute). */
export async function watchStep(db: SupabaseClient, now = new Date(), fetchImpl: typeof fetch = fetch, budgetMs?: number): Promise<WatchStep> {
  const out: WatchStep = { checked: 0, opened: 0, changed: 0, byHand: 0, left: 0, emailed: false, ready: true, errors: [] };
  // Before migration 0015 there's nothing to watch: skip quietly rather than report an error every day.
  const { error: notYet } = await db.from('opportunities').select('watch_enabled', { head: true, count: 'exact' }).limit(1);
  if (notYet) { out.ready = false; return out; }
  try {
    const run = await runWatch(db, { now, fetchImpl, ...(budgetMs != null ? { budgetMs } : {}) });
    const t = worthTelling(run.results);
    Object.assign(out, { checked: run.results.length, opened: t.opened.length, changed: t.changed.length, byHand: t.byHand.length, left: run.left });
    if (t.opened.length || t.changed.length || t.byHand.length || t.nextCohort.length) {
      const execs = (await executiveAccounts()).valid;
      const listItems = digestText(t);
      const changed = t.opened.length + t.changed.length + t.byHand.length + t.nextCohort.length;
      const template = await renderActiveEmail('opportunities_digest', { subject: digestSubject(t), text: listItems }, { count_changed: changed, list_items: listItems, review_link: `${SITE.url}/backoffice/scholarships?tab=all` });
      const res = await sendNotification({ kind: 'opportunity_watch', to: execs, subject: template.subject, text: template.text, html: template.html });
      out.emailed = res.ok;
      if (!res.ok) out.errors.push(`Opportunities digest not sent: ${res.error}`);
    }
  } catch (e) {
    out.errors.push(`Opportunity watcher: ${e instanceof Error ? e.message : e}`);
  }
  return out;
}
