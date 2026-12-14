/** Shapes shared by the automatic-email planner, composer and templates. */

/** A programme as the automatic emails need it (from Sanity: lib/automations/programmes.ts). */
export type AutoProgramme = {
  id: string;
  slug: string;
  title: string;
  theme?: string | null;
  summary?: string | null;
  start: string;
  end?: string | null;
  allDay?: boolean;
  venue?: string | null;
  mapUrl?: string | null;
  meetingPoints?: string[] | null;
  livestreamUrl?: string | null;
  recordingUrl?: string | null;
  flyerUrl?: string | null;
  remindersEnabled?: boolean | null;
  reminderLists?: string[] | null;
  reminderNote?: string | null;
  sermons?: { title: string; slug: string }[];
};

/** A contact with a birthday (day and month, never a year). */
export type BirthdayPerson = { id: string; day: number; month: number };

/** A "Send later" campaign waiting for its day. */
export type ScheduledCampaign = { id: string; subject: string; scheduled_at: string };
