# Automatic emails

Reminders, recaps, birthdays, the new-month and holiday greetings, the Saturday email to the General
Secretaries, and "Send later" newsletters all go through **one daily job**. Settings and history:
**/backoffice/automations** (under Newsletters in the menu).

## 1. Platform limits (checked December 2026)

| Service | Plan | Limit that matters here |
|---|---|---|
| **Vercel cron** | Hobby | A cron job may run **once a day** at most, and only to the hour: `0 5 * * *` fires at some minute between 05:00 and 05:59 UTC. More than one job is allowed (the limit is per project, not 1), but a job can't run twice a day, so nothing can be sent "at 07:00" by waking up at 07:00. Functions here are given 60 s. |
| **Brevo** (transactional API, newsletters and automatic emails) | Free | **300 emails a day** for the whole account (`GET /v3/account` reports plan `free`, `creditsType: sendLimit`, `credits` = what is left today). `scheduledAt` can be up to **72 hours** ahead and may go out up to ~5 minutes late. One call takes up to 2000 recipients; `messageVersions` lets each person get their own subject and body. Brevo does **not** accept standard headers such as `List-Unsubscribe` on transactional emails. |
| **Resend** (alerts to the executives, thank-you notes) | Free | **100 emails a day and 3,000 a month** (emails received count too). Over the limit it answers HTTP 429 `daily_quota_exceeded` / `monthly_quota_exceeded`. |

## 2. How it works

- **One cron job**, `/api/cron/daily`, at `0 5 * * *` (between 06:00 and 07:00 in Lagos). It replaces
  the old `/api/cron/newsletter` and does everything the old one did (newsletter queue, the Supabase
  keep-alive, emptying Recently deleted) plus the automatic emails. Vercel sends
  `Authorization: Bearer CRON_SECRET`; anything else is refused.
- It **plans the whole day** and hands every email to Brevo with `scheduledAt` for its exact time:
  reminders, birthdays and greetings at 07:00, the Saturday GS email at 15:00 (Lagos time).
- **One email per person per day** for the automatic ones: if someone has a day-of email, two reminders
  and a new-month greeting, they get one email with those sections in that order. Birthday emails, the
  admin digest, the GS email and newsletters stay separate.
- **Daily limit**: `NEWSLETTER_DAILY_CAP` (default 300), or Brevo's own "left today" if that is lower.
  Test sends and alerts that fell back to Brevo count. When there isn't room, emails go in this order:
  1. the day-of email, and any reminder that would be wrong tomorrow
  2. a small reserve for alerts that fall back to Brevo
  3. other reminders and birthdays
  4. the Saturday GS email
  5. greetings (new month, new year, holidays)
  6. "Send later" messages and newsletters

  Anything tied to a date that doesn't fit is **dropped** (recorded, and the executives are told).
  Greetings and newsletters wait for the next day.
- **Alerts** to the executives (`sendNotification`) go through Resend first and switch to Brevo when
  Resend's daily or monthly limit is reached, or after two failed retries. Which service sent each one is
  shown under Automations → History.

## 3. What goes out

| Email | When (Lagos) | To | Notes |
|---|---|---|---|
| Programme reminders | 50, 40, 30, 21, 14, 7, 3, 2 days before and on the day, 7 AM | Newsletter subscribers + current members of the programme's chosen lists (default: COP, COGS, Household Executives, JCCF Unit Assistants), once each | Switch off per programme ("Reminder emails" in the programme form). A programme added late only gets the reminders still ahead. The day-of email has the time, venue and meeting points with Google Maps directions, and the livestream if set. Every reminder has an "Add to Google Calendar" button. |
| Recap | The first morning after the programme ends that has a recording or a sermon | Same people | Checked daily for 14 days; then given up and the executives told. |
| Birthday | 7 AM | The person (contacts with an email) | 29 February is kept on 28 February in other years. 10 messages with scripture; nobody gets the same one two years running. |
| Birthday list | 7 AM, only when there are birthdays today or tomorrow | The executives (Resend) | Name, list and position, fellowship, phone, including people with no email. |
| New month | 1st of the month, 7 AM | Subscribers (unless they turned greetings off) + list members who turned greetings on | Your message (Automations → Your words) and the month's programmes. The executives are reminded 3 days before. On 1 January the new-year email goes instead. |
| Holidays | 7 AM on Good Friday, Easter, Ascension (Easter + 39), Pentecost (Easter + 49), 1 October, Christmas | As new month | Easter by the Gregorian (Meeus/Jones/Butcher) algorithm. |
| Saturday GS email | Saturdays, 3 PM | Current members of the Committee of General Secretaries | "JCCF programmes for the next 3 weeks: please announce in [Fellowship]". Opening (worded differently each week, always "JCCF is all of us" and the fellowship), the next 21 days, announcements (Announcements page), your note, the thank-you. Goes even when nothing is coming up. |
| "Send later" | The time chosen | The message's audience | Newsletters scheduled in Newsletters; they go with the same daily job, after the automatic emails. |

Everyone can choose in **Manage your emails** (the link at the bottom of every email, `/unsubscribe?t=…`):
first name, reminders (all / fewer: a week before, on the day and the recap / none), greetings, birthday
email, newsletters, or unsubscribe from everything. Unsubscribed, bounced and spam-marked addresses get
nothing.

**Test mode is on until you turn it off** (Automations → Switches). In test mode every automatic email
goes only to the executives, marked [TEST], with a line saying how many people would have got it and from
which lists. A banner shows across the backoffice while it's on.

## 4. Setting it up

1. **Run the migration** before deploying this code (the site reads the new `first_name` and
   `greeting_name` columns): Supabase dashboard → SQL Editor → New query → paste
   `supabase/migrations/0012_automations.sql` → Run. It only adds columns, tables and functions, and it is
   safe to run twice.
2. **Environment variables** (Vercel → Settings → Environment Variables). Nothing new is required.
   Already used: `CRON_SECRET`, `BREVO_API_KEY`, `RESEND_API_KEY`, `RESEND_FROM`, `SUPABASE_SECRET_KEY`,
   `NEXT_PUBLIC_SANITY_PROJECT_ID`, `SANITY_API_READ_TOKEN`. Optional: `NEWSLETTER_DAILY_CAP` (default 300),
   `RESEND_DAILY_LIMIT` (default 100), `RESEND_MONTHLY_LIMIT` (default 3000).
3. **Run `supabase/migrations/0013_dispatcher_runs.sql`** the same way: every run of the daily job (and
   every **Plan now**) is logged there, and the Automatic emails page shows the last one, or its error in
   plain words, with a red warning if the job hasn't run for over 26 hours.
4. Deploy. The morning run plans the next 30 days; **Plan now** on **/backoffice/automations** does it
   straight away (it never sends). Press **Send me a test now**, and turn test mode off when you're happy.

**What Vercel should show** (Project → Settings → Cron Jobs): one job, path `/api/cron/daily`, schedule
`0 5 * * *` (05:00 UTC, 6 AM in Lagos), enabled. Its **View logs** lists each run; **Run** starts it now.
Vercel sends `Authorization: Bearer <CRON_SECRET>` by itself when the `CRON_SECRET` environment variable is
set for Production; without it the route answers 503 and does nothing. Cron jobs run on Production
deployments only (not previews).

## 5. Seeing a day before it happens

```
npm run dispatch -- --date=2027-04-01 --dry
```

Uses the real database and Sanity, read-only: it prints what would be planned and sent that day (counts,
subjects, programme titles, what would be dropped) and writes and sends nothing. It refuses to run on
Vercel or with `NODE_ENV=production`. It needs migration 0012 to have been run.

```
npm run dispatch -- --plan
```

**Plan now** from your computer: saves today's 30-day plan, exactly as the daily job's first step does.
Writes only `scheduled_messages` (and the run log); never sends and never uses the day's allowance.

## 6. Limits of this design

- **One-click unsubscribe headers (RFC 8058).** Brevo's transactional API doesn't accept `List-Unsubscribe`
  headers, and can't set any header per person, so the emails carry the unsubscribe and "Manage your
  emails" links in the footer instead. `/api/unsubscribe` already answers RFC 8058 one-click POSTs, ready
  for a provider that can set the header.
- **Exact times.** Brevo may send a scheduled email up to about 5 minutes late. A programme starting
  before 7 AM still gets its day-of email at 7 AM (or straight away when the job runs, if that's later).
- **Combining.** Someone who gets a day-of email, a reminder and a greeting on the same day gets one email
  with three sections. Its place in the queue is that of its most urgent section.
