import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fillPlaceholders } from '@/lib/newsletter/brevo-send';
import { SITE } from '@/lib/site';
import { birthdayMessage, GS_CLOSING, gsOpening, gsSubject } from './copy';
import { addDays, daysBetween } from './dates';
import { digestPeople, gsAnnouncements, sectionFor, subjectFor, type Row } from './dispatch';
import { loadPeople } from './people';
import { startDay } from './plan';
import { programmesFrom } from './programmes';
import { loadSettings } from './settings';
import { renderBirthday, renderDaily, renderDigest, renderGsWeekly, renderScholarshipDigest } from './templates';
import { digestIsEmpty, digestSubject, loadDigest } from '@/lib/scholarships/digest';
import { GS_WINDOW_DAYS } from './config';

/** A sample reader, so the preview shows a greeting the way members see it. */
const SAMPLE = { greeting: 'Dear Tolu', first_name: 'Tolu', full_name: 'Tolu Adeyemi', manage_url: `${SITE.url}/unsubscribe?t=preview`, unsubscribe_url: `${SITE.url}/unsubscribe?t=preview` };

/**
 * One planned message as its own email, for "Preview" on the Automations page (with any edited subject
 * or text). On the day, a person with several messages gets them combined into one email.
 */
export async function previewMessage(db: SupabaseClient, id: number): Promise<{ subject: string; html: string } | { error: string }> {
  const { data } = await db.from('scheduled_messages').select('id, kind, ref, offset_days, due_date, send_at, priority, title, subject_override, body_override, status').eq('id', id).maybeSingle();
  if (!data) return { error: 'That email isn’t in the plan any more.' };
  const m = { ...(data as Row), due_date: String((data as Row).due_date).slice(0, 10) };
  const settings = await loadSettings(db);
  const fill = (r: { html: string }, subject: string) => ({ subject: fillPlaceholders(subject, SAMPLE), html: fillPlaceholders(r.html, SAMPLE) });

  if (m.kind === 'reminder' || m.kind === 'recap' || m.kind === 'new_month' || m.kind === 'new_year' || m.kind === 'holiday') {
    let programmes;
    try { programmes = await programmesFrom(m.due_date); } catch (e) { return { error: e instanceof Error ? e.message : 'Sanity couldn’t be reached.' }; }
    const byId = new Map(programmes.map((p) => [p.id, p]));
    const section = sectionFor(m, byId, programmes, settings, m.due_date);
    if (!section) return { error: 'The programme for this email was removed.' };
    return fill(await renderDaily({ sections: [section], preheader: '' }), subjectFor(m, byId, m.due_date));
  }
  if (m.kind === 'birthday') {
    const msg = birthdayMessage(m.ref, Number(m.due_date.slice(0, 4)));
    return fill(await renderBirthday({ line: m.body_override ?? msg.line, verse: msg.verse }), m.subject_override ?? 'Happy birthday, Tolu');
  }
  if (m.kind === 'gs_weekly') {
    let programmes;
    try { programmes = await programmesFrom(m.due_date); } catch (e) { return { error: e instanceof Error ? e.message : 'Sanity couldn’t be reached.' }; }
    const upcoming = programmes.filter((p) => startDay(p) >= m.due_date && startDay(p) <= addDays(m.due_date, GS_WINDOW_DAYS));
    const f = 'your fellowship';
    const r = await renderGsWeekly({ opening: gsOpening(f, Math.floor(daysBetween('2026-01-03', m.due_date) / 7)), programmes: upcoming, announcements: await gsAnnouncements(db, m.due_date), note: m.body_override ?? settings.gs_weekly_note, closing: GS_CLOSING });
    return fill(r, m.subject_override ?? gsSubject(f));
  }
  if (m.kind === 'birthday_admin_digest') {
    const { contacts, members } = await loadPeople(db);
    const r = await renderDigest({ day: m.due_date, today: digestPeople(contacts, members, m.due_date), tomorrow: digestPeople(contacts, members, addDays(m.due_date, 1)) });
    return { subject: 'Birthdays today', html: r.html };
  }
  if (m.kind === 'scholarship_digest') {
    const content = await loadDigest(db, m.due_date).catch(() => null);
    if (!content) return { error: 'Opportunities couldn’t be read (is migration 0014 in?).' };
    if (digestIsEmpty(content)) return { error: 'Nothing new and nothing closing that week yet, so as things stand no email would go. Approve opportunities in Scholarships to fill it.' };
    return fill(await renderScholarshipDigest({ content, intro: m.body_override }), m.subject_override ?? digestSubject(content));
  }
  return { error: 'A “Send later” message: open it in Newsletters to see it.' };
}
