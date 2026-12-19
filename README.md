# JCCF FUTA website

The public website of the **Joint Christian Campus Fellowship (JCCF), Federal University of Technology, Akure** — jccffuta.org.

- Product requirements: `JCCF FUTA Website — Product Requirements Document.md`
- Design system and build spec: `DESIGN.md` (tokens in `jccf-theme.css`). §17 records the anti-slop audit and overrides earlier sections.
- Design rules for any UI change: `ANTI-SLOP.md`
- Content sources: `Reviewed JCCF Constitution (2024).pdf`, the official logo, the @jccf_futa YouTube channel

Stack: Next.js 16 (App Router, TypeScript) · Tailwind CSS v4 · Sanity (content, Studio at `/studio`) · Supabase (forms, backoffice Google sign-in) · Resend (site emails) · Brevo (newsletter) · YouTube (video) · Cloudinary (sermon audio) · Cloudflare (DNS, Email Routing, Turnstile) · GSAP + Lenis. Hosted on Vercel Hobby.

---

## Run it locally

```bash
npm install
cp .env.example .env.local   # every key is optional to start; never commit .env.local (public repo)
npm run dev                  # http://localhost:3000
```

**Every integration is optional.** With an empty `.env.local` the whole site works:

| Missing | What happens |
| --- | --- |
| Sanity | Pages use the seed content in `lib/content/seed.ts` (from the constitution). `/studio` shows setup instructions. |
| Supabase | In development, forms succeed and log to the terminal (prayer text is never logged). **In production they refuse with a friendly message**, so nothing a student sends is silently lost. |
| YouTube API key | Sermons come from the channel’s public RSS feed (latest 15 videos). Playlists/series and automatic live detection need the key. |
| Turnstile | In development, forms work without the spam check. **In production every form refuses submissions** (and the logs say why) until `TURNSTILE_SECRET_KEY` is set in Vercel; the site key is in the code. |
| Resend / Brevo | Forms still save to Supabase; no alert or confirmation emails, and subscribers wait in `/backoffice/newsletters` until Brevo is connected. |

Other scripts: `npm run build`, `npm run typecheck`, `npm test` (database and server tests: the real migrations in an in-memory Postgres, PGlite; no Supabase project, keys or network needed; `npm test -- import` runs only files with “import” in the name), `npm run theme -- "#FA0404"` (regenerate colours), `npm run icons` (rebuild the icon set after adding a name to `scripts/build-icons.mjs`).

---

## Setting up the services

Step by step in **[SETUP.md](SETUP.md)**: domain and Cloudflare (DNS, Email Routing, Turnstile), Vercel, Sanity, Supabase (run migrations `0001` to `0007` in order), Resend, Brevo, YouTube, Cloudinary, Telegram, giving (bank account in the Studio) and weekly backups. Every variable is listed in `.env.example`.

---

## Content checklist before launch

Seed content marked **PLACEHOLDER** (`placeholder: true`) in `lib/content/seed.ts` is *not confirmed*. It appears only in development, labelled **Sample**. Production builds hide it (unconfirmed programmes, executive names and posts disappear; fellowship schedules are not shown). To review layouts with sample content on a preview deployment, set `NEXT_PUBLIC_SHOW_SAMPLE_CONTENT=true`. Replace it in the Studio:

- [x] Programme dates for 2026/27 (from the official JCCF Calendar). Still needed: **times, venues and flyers** for each programme (set in the Studio; untick “Time not announced yet”)
- [ ] Every fellowship’s meeting days, time, venue, president and contacts (send the Excel template to presidents through JCCFCOP). Cards show “Schedule to be confirmed” until then. Until Sanity is connected, type them into `content/fellowships.csv` (see `content/README.md`); the same file uploads at `/studio/import` later.
- [ ] Household Executive names, photos, department and level; unit coordinators
- [x] Staff advisers and patrons (from the JCCF Calendar 2026/27)
- [ ] Secretariat address, phone, WhatsApp channel, Instagram and Facebook links
- [ ] Bank name and account number (Give settings, Sanity Administrators only)
- [x] Real photos for the Home page and fellowship pages (`npm run photos` reads them from "Fellowship info/")

## Handover (each new executive)

In the back office: Settings → New generation, an 8-step checklist that records who did each step and when (shown on Home from 1 June to 31 July). More in [SETUP.md](SETUP.md#handover-each-new-executive).

## Back office map

Six places, the same on a computer (sidebar) and a phone (bottom bar: Home, Inbox, Content, Messages, More).

| Menu | Inside |
| --- | --- |
| Home | Greeting, quick actions, the live switch, 4 numbers, Needs you, next programme, Handing over? |
| Inbox | Contact messages · Prayer requests (the badge counts unread ones) |
| Content | Programmes & sermons · Testimonies · Opportunities · Fellowships · Blog |
| Messages | Messages (All, Drafts, Scheduled, Sent, Recently deleted) · Automatic & sending (Automatic emails, Sending room, Saturday announcements) |
| People | Subscribers · Lists (contact lists and email lists) · Birthdays |
| Settings | New generation · Website · Give · Join guide · History; Advanced and System for admins only |

Old addresses (`/backoffice/dashboard`, `/backoffice/people`, `/backoffice/drafts`, `/backoffice/system` and others) redirect; the list is in `next.config.ts`. `app/backoffice/sections.ts` decides which section and tab each page belongs to.

### Admins

`public.executives` is the only list of who can sign in. Admins are the rows with `is_admin = true`: they can open Settings → Advanced and Settings → System (Services, keys, sending) and remove back office access. Nobody is an admin until you set it, once, in the Supabase SQL editor after migration 0019:

```sql
-- One line per admin (there are three). Adds anyone not on the list yet; safe to run again.
insert into public.executives (email, is_admin)
values ('admin email 1', true), ('admin email 2', true), ('admin email 3', true)
on conflict (email) do update set is_admin = true, removed_at = null, removed_by = null;
```

Check with `select email, is_admin from public.executives where is_admin;`. The addresses are never written in the code or this repo.

The database keeps at least one admin and stops anyone removing their own access.

### Checking permissions

[docs/permissions-test.md](docs/permissions-test.md) is a 15-minute manual test with a non-admin account: what it can do, the admin-only addresses it must be refused, and removing access. Run it after migration 0019, and after any change to `app/backoffice/guard.ts`, `lib/admin/permissions.ts` or the executives policies.

### Nothing is deleted

Every delete in the back office is a soft delete: drafts, subscribers, opportunities, sources, the watchlist, announcements and email lists move to Recently deleted and can be restored for 30 days. The daily job also tidies drafts with no subject and no message that are over a day old, the same way.

## Public form limits

`/api/newsletter`, `/api/contact`, `/api/prayer` and `/api/testimonies` allow 10 tries a minute and 50 an hour from one address (stored as a hash, never the address itself). After that they answer 429, “Too many tries. Wait a minute and try again.”

- With `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` set (Vercel → Settings → Environment Variables; a free Upstash Redis database), the count is shared by every server.
- Without them the count is kept in memory **per server instance**: each Vercel instance counts on its own and forgets on restart, so it slows a flood down but is not exact. Set the Upstash keys before a busy launch.

## Security headers

`next.config.ts` and `lib/csp.ts` set the headers, including the content security policy (Supabase is allowed by its exact address, from `NEXT_PUBLIC_SUPABASE_URL`).

**HSTS** is `max-age=63072000; includeSubDomains; preload` in production. It tells browsers to use HTTPS only, for two years, on this domain **and every subdomain**. Before submitting the domain to hstspreload.org, check that every subdomain (including any mail or old ones) serves HTTPS; once preloaded it is slow to undo.

---

## Project map

```
app/(site)/            public pages (Home, About, Leadership, Fellowships, Programmes, Media + sermon pages, Give, Prayer, Contact, News, Gallery)
app/api/               newsletter, prayer, contact, revalidate, calendar/[slug] (.ics), unsubscribe, cron/daily (the one daily job: automatic emails, newsletter batches, Supabase keep-alive; AUTOMATIONS.md)
app/backoffice/        backoffice (Google sign-in; only accounts in public.executives): overview, fellowships, content, newsletters (write, test, send), subscribers, email lists, contact lists (+ spreadsheet import), birthdays, inbox
app/studio/            Sanity Studio
components/            UI primitives (ui/), site chrome (site/), and feature components
lib/data.ts            every content read: Sanity, else seed
lib/youtube.ts         sermons: Data API → RSS → snapshot
lib/live.ts            live status: admin toggle, else YouTube check in programme windows
lib/email.ts           Resend: new-message alerts to the executives (never the content) + “you’re subscribed”
lib/newsletter/        newsletter tool: templates (render.tsx), send queue, Brevo delivery, audiences
lib/brevo.ts           Brevo: optional copy of the subscriber list
lib/integrations.ts    which services have keys (server only)
lib/sanity/write.ts    server-only Sanity client with the write token (backoffice)
lib/motion/            GSAP/Lenis motion layer driven by data-* attributes (DESIGN §8)
sanity/                schemas, Studio structure, Excel/CSV fellowship import tool
supabase/migrations/   database schema + row-level security
tests/                 npm test: contacts, import, audiences, unsubscribe, email look-ups, row-level security
```

Brand colours were sampled from the official logo: red ring `#FA0404` (light-mode primary `#BC0001` for AA contrast), green `#06903F`, yellow glow `#FADD26`.
