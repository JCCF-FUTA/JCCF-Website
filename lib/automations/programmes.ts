import 'server-only';
import { createClient } from 'next-sanity';
import { apiVersion, dataset, projectId } from '@/lib/sanity/env';
import { addDays, type Day } from './dates';
import type { AutoProgramme } from './types';

/**
 * Programmes for the automatic emails, straight from Sanity (what the backoffice edits). Never the sample
 * programmes the website falls back to: if Sanity can't be reached this throws, and the day's programme
 * emails are skipped rather than sent about programmes that don't exist.
 */
// Hidden programmes (e.g. the COP Retreat) get no reminders, recaps or mentions in any email.
const QUERY = `*[_type == "programme" && hidden != true && defined(slug.current) && defined(start) && start >= $from] | order(start asc){
  "id": _id, "slug": slug.current, title, theme, summary, start, end, "allDay": coalesce(allDay, false),
  venue, mapUrl, meetingPoints, livestreamUrl, recordingUrl, "flyerUrl": flyer.asset->url,
  remindersEnabled, reminderLists, reminderNote,
  "sermons": *[_type == "sermon" && defined(slug.current) && (programme._ref == ^._id || _id in coalesce(^.relatedSermons[]._ref, []))] | order(coalesce(datePreached, date) asc)[0...3]{ title, "slug": slug.current }
}`;

export async function programmesFrom(today: Day): Promise<AutoProgramme[]> {
  if (!projectId) throw new Error('Sanity isn’t set up (NEXT_PUBLIC_SANITY_PROJECT_ID), so programme emails were skipped.');
  const client = createClient({ projectId, dataset, apiVersion, useCdn: false, token: process.env.SANITY_API_READ_TOKEN || undefined, perspective: 'published' });
  // Recaps look back up to 15 days after a programme ends; multi-day programmes can start earlier still.
  const from = `${addDays(today, -40)}T00:00:00Z`;
  const rows = await client.fetch<AutoProgramme[]>(QUERY, { from }, { cache: 'no-store' });
  return (rows ?? []).filter((p) => p.id && !p.id.startsWith('drafts.'));
}
