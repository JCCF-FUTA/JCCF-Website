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

<!-- Sections 3–6 are filled in by later steps. -->
