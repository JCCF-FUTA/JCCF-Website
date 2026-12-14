# Setting up the services

Every service the JCCF FUTA website uses, in the order to set them up. All of them are on free plans.

**Two rules for every account**

1. **Sign up with the shared JCCF FUTA Household account** (or a role email such as info@jccffuta.org), never a personal one, so access passes with the office at handover.
2. **No payment card on any JCCF account.** Then a free limit can only pause a service, never bill JCCF. This is why Cloudflare R2 is not used: it needs a card.

The repo is **public**. Keys go in `.env.local` on your computer (never committed) and in Vercel's environment variables. Every variable is listed in `.env.example`. Only `NEXT_PUBLIC_` variables are safe for the browser; every other key is secret and server only.

What each service does:

| Service | Job |
| --- | --- |
| Spaceship | Domain registrar for jccffuta.org (nothing else is set there) |
| Cloudflare | DNS, Email Routing (receiving mail), Turnstile (form spam check) |
| Vercel (Hobby) | Hosting |
| Sanity | Content and the Studio at `/studio` |
| Supabase | Private form data: prayer requests, messages, subscribers, backoffice sign-in list |
| Resend | Emails the site sends: new-message alerts, "you're subscribed" |
| Brevo | Delivers the newsletters written in `/backoffice/newsletters` (nobody needs to open Brevo) |
| YouTube | Video sermons (embedded on each sermon page) |
| Cloudinary | Audio sermons (MP3) and newsletter photos |
| Telegram | Optional: a channel post shown on a sermon or gallery album |
| GitHub (private repo) | Weekly encrypted backups |

Not used: Cloudflare R2, Spotify, SoundCloud, Vimeo. Don't add them.

---

## 1. Domain and Cloudflare

jccffuta.org is **registered at Spaceship**, and its **DNS is on Cloudflare**: Spaceship's nameservers for the domain point to the two Cloudflare nameservers. Add every DNS record in Cloudflare, never in Spaceship.

1. Cloudflare → *Add a site* → jccffuta.org (Free plan). Copy the two nameservers it gives you.
2. Spaceship → Domain list → jccffuta.org → *Nameservers* → *Custom* → paste the two Cloudflare nameservers. Wait for Cloudflare to say the site is active (minutes to a few hours).
3. **Email Routing (receiving only).** Cloudflare → Email → *Email Routing* → enable. It adds its own MX and SPF records on the root domain. Add routes: pro@, gensec@, info@jccffuta.org, each forwarding to the current office holder's inbox. At handover, change where they forward.
4. **Turnstile.** The widget exists (Cloudflare → Turnstile, hostnames jccffuta.org and www.jccffuta.org) and its **site key is in the code** (`lib/turnstile-config.ts`; site keys are public). Only the **secret key** goes in Vercel: copy it from the widget's settings in Cloudflare into `TURNSTILE_SECRET_KEY` (Production), then **redeploy**. Without it, every contact, prayer and newsletter form is refused on the live site (the logs say why). Each form has its own action (`contact`, `prayer`, `newsletter`) and the server only accepts a token solved on that form, on www.jccffuta.org or jccffuta.org. A preview deployment needs its hostname added to the widget in Cloudflare and listed in `TURNSTILE_HOSTNAMES` (comma-separated); `NEXT_PUBLIC_TURNSTILE_SITE_KEY` overrides the site key if a different widget is ever used. Local development shows no spam check unless you set a site key.

### DNS rules (read before adding any email record)

- **Never add an MX record on the root jccffuta.org** for Resend or Brevo. The root MX belongs to Cloudflare Email Routing; another MX there breaks receiving mail. Resend's MX on the **`send.`** subdomain is fine.
- **Only one SPF record may exist per name.** If a service asks for an SPF `TXT` record on a name that already has one, don't add a second: merge the `include:`s into the existing record. For example, the root record from Email Routing plus a Brevo include becomes one record:
  `v=spf1 include:_spf.mx.cloudflare.net include:spf.brevo.com ~all`
  Use the exact includes each dashboard shows you.
- Email records (MX, TXT, DKIM `CNAME`s) must be **DNS only** (grey cloud), never proxied.
- Add a DMARC record once, on `_dmarc`: `v=DMARC1; p=none; rua=mailto:pro@jccffuta.org`. Gmail and Yahoo expect it from senders.

## 2. Vercel (hosting)

1. Import the GitHub repo into Vercel (Hobby plan) with the shared Household account.
2. Add the environment variables (Production and Preview): `vercel link` in this folder, then `bash scripts/push-env-to-vercel.sh`. It copies every non-empty variable from `.env.local` that's listed in `.env.example`, without showing values. Set `NEXT_PUBLIC_SITE_URL=https://jccffuta.org` and `CRON_SECRET` to a long random string. `vercel.json` runs one daily job between 6 and 7 AM (Lagos) that sends the automatic emails and the next newsletter batches and keeps the free Supabase project from pausing (AUTOMATIONS.md). It needs `CRON_SECRET`.
3. Domains → add jccffuta.org and www.jccffuta.org, then add the records Vercel shows in Cloudflare.

## 3. Sanity (content)

1. Create a project at sanity.io/manage → note the **Project ID**; dataset `production` → `NEXT_PUBLIC_SANITY_PROJECT_ID`, `NEXT_PUBLIC_SANITY_DATASET`.
2. API → CORS origins: add `http://localhost:3000` and `https://jccffuta.org` (allow credentials).
3. Members: the shared Household account as **Administrator**; anyone else editing content (e.g. the media team) as **Editor**. Only Administrators can publish *Give settings*. Sanity has its own logins, separate from the backoffice list.
4. API → Webhooks: URL `https://www.jccffuta.org/api/revalidate` (with **www**: the bare domain redirects, and webhooks don't follow redirects), all document types, create/update/delete, set a secret, and put the same value in `SANITY_REVALIDATE_SECRET`. Published changes then show within a minute. The webhook must cover **every** document type (blog posts are type `post`; programmes, sermons, leaders and units too): leave the filter empty, or if it has one, make sure `post` is in it.
5. API → Tokens → *Add API token*, permission **Editor** → `SANITY_API_WRITE_TOKEN` (server only). The backoffice uses it to add, edit, delete and import programmes, sermons, blog posts, fellowships, leaders and units, and for the live banner.
6. Open `/studio`, fill in **Site settings** and **Give settings**. Everything else is managed in the backoffice (step 8).
7. Open `/backoffice/fellowships` and press **Copy all into Sanity** once. That copies `content/fellowships.csv` with logos and photos. From then on, fellowships are added and edited at `/backoffice/fellowships`.
8. **Programmes, Blog, Leaders, Units** (`/backoffice/programmes` and so on): while Sanity has none of a type, the website shows the content it was built with. Press **Copy what the site shows now** on that page first, so nothing disappears when the first new item is added. Each page has *Import or export a spreadsheet*: download the template or an export, edit it in Excel, and import the .xlsx or .csv back (rows are matched by web address, or by name for leaders and units; blank cells change nothing; nothing is deleted). Sermons and Fellowships have the same panel.
9. **Old News & devotionals posts → Blog** (once, after deploying the blog): every post now has a *Category*. The site already reads old posts correctly, but run this once so the Studio shows the category too:
   - `npm run migrate:blog` → a dry run: lists each post and the category it will get, changes nothing.
   - `npm run migrate:blog -- --apply` → writes it. Nothing is deleted; posts that already have a category are left alone, so running it twice is safe.
10. **Leadership** now lives in the admin's contact lists (Dec 2026): the Leadership page shows the **current** generation's Household Executives (with photos) and Unit Assistants from *Admin → Contact lists*. Past generations are only in the admin. *Executive generations* and *Office order* are hidden in Studio (their documents are kept). The old Sanity importer is gone; each list has its own *Import spreadsheet* button.
11. **Join JCCF guide** (`/join-jccf`, once). Until it exists in Sanity the page shows the guide it was built with, taken from the constitution.
   - `npm run seed:join` → a dry run: lists the requirement groups, steps and questions it would create, changes nothing.
   - `npm run seed:join -- --apply` → creates *Join JCCF guide (fellowship registration)* in the Studio. It never overwrites an existing guide.
   - The tab *To fill in (hidden until filled)* has four fields the constitution doesn't cover: this semester's registration dates, where to hand in the letter, the yearly University registration, and how to renew. Each block stays off the page until an executive fills it in. Don't add dues, levies or amounts to this page.

12. **Move Leadership to the contact lists** (once, after Supabase migration 0009, §4):
   - `npm run migrate:lists` → a dry run: lists the sessions it would create (one per Sanity generation; the 29th, 2026/2027, if Sanity has none), the officers it would add as Household Executives, who would be new to contacts, and the photos it would copy. Changes nothing.
   - `npm run migrate:lists -- --apply` → writes. People are matched by name; a seat someone else already holds is left alone and reported; photos are copied to Cloudinary (add `--skip-photos` to leave them). It also links existing list entries to their sessions and fellowships. Nothing is deleted; safe to run twice. Until it has run, the Leadership page keeps showing the current generation from Sanity.

## 4. Supabase (private form data and backoffice sign-in)

The backoffice (`/backoffice`) has no passwords. People sign in **with Google**, and only Google accounts listed in the Supabase table `public.executives` get in. That table is the only list: the emails are never written in the code. Today it holds three accounts: the **shared JCCF FUTA Household Google account**, the **official PRO Google account** (it passes from PRO to PRO; never a personal account), and the **developer's**. Everyone on the list sees everything (there are no roles). Anyone else who signs in with Google sees "This account isn't on the list".

**a. Database**
1. Create a project (free) → **SQL Editor** → **New query** → paste all of `supabase/migrations/0001_init.sql` → **Run**. Then a new query with `0002_newsletters.sql` → **Run**, another with `0003_newsletter_tool.sql` → **Run**, and another with `0004_grants.sql` → **Run**, then `0005_newsletter_tracking.sql` → **Run**, then `0006_contacts.sql` → **Run** (private contact lists and birthdays), then `0007_email_lookups.sql` → **Run** (look-ups by email address go through functions, so addresses never appear in Supabase’s request logs), then `0008_contact_categories.sql` → **Run** (contact form categories, the messages inbox, counselling privacy and notes), then `0009_contact_lists_sessions.sql` and, once nothing needs attention, `0010_seat_rules.sql` (see below), then `0011_form_rate_limits.sql` (at most 5 form submissions from one connection in 10 minutes; until it runs, each server counts in memory). In that order. `0003` and later are safe to run again. If a backoffice page says “permission denied for table …”, run `0004_grants.sql` (newer Supabase projects don’t give the API access to new tables by default; row-level security still limits every table to executives).
   After `0006`, check the contact tables are private: run `supabase/tests/0006_contacts_rls.sql` in the SQL editor (every row: `rls_on` true, every `anon_*` false), and `npm run check:contacts-rls` on your computer (tries to read and write them with the website’s public key; it must say OK). Run `0007` before deploying the code that uses it. Without it, newsletters can’t be sent, the search boxes and email histories come up empty, someone signing up again isn’t put back on the newsletter, and unsubscribes don’t reach the contact lists. Then, once, copy the old “Fellowship presidents” audience into the Committee of Presidents list: `npm run copy:presidents` (a dry run that changes nothing), then `npm run copy:presidents -- --apply`. No fellowship in Sanity has a president’s email yet; add `--use-fellowship-email` to use the fellowships’ contact emails instead.
   **Migration 0008 on the live project.** It only adds columns, a notes table, a rate-limit function and rules; nothing is dropped and existing messages stay (they become *General inquiry*; ones already marked handled count as read). Try it on a copy first: create a second free Supabase project (or a branch), run `0001`–`0008` there, point `.env.local` at it, send a test message from each category at `/contact`, and check `/backoffice/messages`. Then, on the live project: SQL Editor → **New query** → paste all of `0008_contact_categories.sql` → **Run** (safe to run twice). Run it **before** deploying the new contact form; if the form goes live first, messages are still saved in the old shape and the server log says to run the migration. After it, counselling messages can't be deleted, even from the SQL editor, unless someone drops the `keep_counselling_messages` trigger on purpose.
   **Migrations 0009 and 0010 (contact lists: sessions, seats, soft delete, history, public Leadership read).** 0009 only adds tables, columns, functions and rules; no person or entry is deleted.
   1. On your computer: `npm run check:seats`. It reads the live lists (changes nothing) and lists any seat with two people in it, e.g. two Presidents for one fellowship in one session, plus entries whose session, fellowship, office or unit it can't match.
   2. Try 0009 on a copy first (a second free Supabase project with `0001`–`0009`), then on the live project: SQL Editor → paste all of `0009_contact_lists_sessions.sql` → **Run**. It switches on every seat rule the data already follows. For a list that still has clashes it prints a notice and leaves that rule off; nothing fails.
   3. Deploy the new code **after** 0009 (the backoffice and newsletters read the new columns).
   4. Run `npm run migrate:lists` (dry run), then `npm run migrate:lists -- --apply` (Sanity step 12): it creates the sessions and links existing entries to them.
   5. Open Admin → Contact lists → **Needs your attention** and settle each case. When it says everything is resolved, run `0010_seat_rules.sql` the same way. Until then, 0010 stops with "could not create unique index" and changes nothing.
   Deleting: "Delete person completely" moves someone to Admin → Contact lists → **Recently deleted** for 30 days. The daily cron (`/api/cron/daily`, needs `CRON_SECRET`) then deletes them for good with their Cloudinary photos, and replaces their name, email and phone in the change history with "Deleted person". "Delete permanently now" does the same at once; both need `SUPABASE_SECRET_KEY` on the server, because signed-in executives can't delete rows or change the history.
2. Project Settings → API Keys → `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_…`) and `SUPABASE_SECRET_KEY` (`sb_secret_…`, server only). Older projects' `anon` and `service_role` keys also work, as `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`.

**b. Google sign-in** (do this signed in to Google as the shared Household account, so the setup stays with JCCF)
1. console.cloud.google.com → project picker → **New project** → "JCCF FUTA website" → Create.
2. Menu → **Google Auth Platform** (or APIs & Services → OAuth consent screen) → **Get started**: app name "JCCF FUTA backoffice", support email = the Household account, audience **External**, contact email = the Household account → Create.
3. **Audience** → leave it in **Testing** and under **Test users** add the backoffice Google accounts (Household, PRO, developer). Only test users can then complete Google sign-in at all: a second lock on top of the list.
4. Supabase → Authentication → **Sign In / Providers** → **Google** → copy the **Callback URL** it shows (`https://<ref>.supabase.co/auth/v1/callback`).
5. Google → **Clients** → **Create client** → *Web application* → name "Supabase". **Authorized JavaScript origins**: `https://jccffuta.org` and `http://localhost:3000`. **Authorized redirect URIs**: the Supabase callback URL from step 4 → Create. Copy the **Client ID** and **Client secret**.
6. Supabase → **Google** provider → **Enable** → paste Client ID and Client secret → Save.
7. Supabase → Authentication → **URL Configuration** → Site URL `https://jccffuta.org`; **Redirect URLs** → add `https://jccffuta.org/backoffice/auth/callback` and `http://localhost:3000/backoffice/auth/callback` → Save.
8. Optional, recommended: Sign In / Providers → **Email** → turn it off. The backoffice only uses Google.

**c. Who can get in**
1. SQL Editor → paste `supabase/snippets/add_executive.sql` → replace `<EMAIL>` and `<LABEL>` → Run. Once per account (the Household account, the PRO account, and the developer's).
2. Check: open `/backoffice` → **Sign in with Google** → choose the account → you land on the Overview. Any other Google account lands on "This account isn't on the list".

To remove someone, delete their row (the snippet has the line). Row-level security is on for every table and checks the same list, so a removed account can read nothing even if it still has a session.

## 5. Resend (emails the site sends)

Resend sends three kinds of email: alerts when a contact message or prayer request arrives, a short thank-you to whoever used the contact form, and a "Thanks, you're subscribed" note. **The text of a prayer request is never put in any email.** Prayer alerts go to the emails in `public.executives`.

Contact form alerts depend on the category the sender picks:

| Category | Alert goes to | What the alert holds |
| --- | --- | --- |
| General inquiry, Others | `CONTACT_INFO_EMAIL` | The whole message, Reply-To the sender |
| Programmes, Collaborations & partnerships | `CONTACT_PRO_EMAIL` and `CONTACT_INFO_EMAIL` | The whole message, Reply-To the sender |
| Report an event or occurrence, Counselling & guidance | `CONTACT_INFO_EMAIL` | **The sender's name only** and a link to `/backoffice/messages`. No message, no contact details, no Reply-To |

Set `CONTACT_INFO_EMAIL` (e.g. info@jccffuta.org) and `CONTACT_PRO_EMAIL` (e.g. pro@jccffuta.org) in Vercel; both are server only. If neither is set, contact alerts go to the emails in `public.executives`. The sender's thank-you never repeats their message.

1. Sign up at resend.com with the shared Household account (free: 100 emails a day).
2. Domains → *Add domain* → jccffuta.org. Resend sends from the **`send.`** subdomain: it shows an MX and an SPF `TXT` on `send`, and a DKIM `TXT` on `resend._domainkey`. Add them in Cloudflare (DNS only), then press *Verify*. Don't add anything on the root domain.
3. Leave **receiving off**. Cloudflare Email Routing receives mail.
4. API Keys → *Create API key* → permission **Sending access**, domain jccffuta.org → `RESEND_API_KEY`.
5. `RESEND_FROM="JCCF FUTA <info@jccffuta.org>"`.

## 6. Brevo (delivers the newsletters)

Newsletters, letters and announcements are written, tested and sent in **`/backoffice/newsletters`**. Brevo only delivers them in the background through its transactional API; nobody needs to open Brevo day to day. Subscribers live in Supabase (`/backoffice/subscribers`).

Free plan: **300 emails a day**. The site sends at most `NEWSLETTER_DAILY_CAP` (default 300) a day, or Brevo's own "left today" if that is lower, counting tests, automatic emails and backup alerts. A bigger send goes out in daily batches: the first straight away, the rest each morning with the daily job. The campaign page shows progress.

1. Sign up at brevo.com with the shared Household account. No card.
2. Senders, domains → *Domains* → add jccffuta.org → add the records Brevo shows in Cloudflare (DNS only) until it shows **Authenticated** (DKIM and DMARC). If it asks for SPF on the root, **merge** it into the existing SPF record (see the DNS rules above).
3. Senders → add and verify **info@jccffuta.org** (the newsletter sender, `NEWSLETTER_FROM_EMAIL`). Replies go to `NEWSLETTER_REPLY_TO`, which Cloudflare Email Routing forwards.
4. SMTP & API → API keys → *Generate* → `BREVO_API_KEY` (server only).
5. If Brevo refuses the site's calls with an "unrecognised IP" error, turn off IP blocking under Security → Authorised IPs: Vercel has no fixed IP address.
6. Optional: `BREVO_LIST_ID`. Only if you also want Brevo to keep a copy of the subscriber list (Contacts → Lists → the list's ID). Sending doesn't use it.
7. First send: write a message → **Send a test** (it goes to the backoffice accounts). Open the test on a phone and press its **Unsubscribe** link: it must open `jccffuta.org/unsubscribe?t=test` ("This link is from a test email"). If it shows `{{params…}}` instead, stop and tell the developer.

8. **Tracking (delivered, estimated views, clicks, bounces).** Make a long random string (for example `openssl rand -hex 32`) and save it as `BREVO_WEBHOOK_SECRET` in Vercel and `.env.local`. Then in Brevo: Transactional → Settings → **Webhook** → *Add a new webhook*:
   - URL: `https://www.jccffuta.org/api/webhooks/brevo?token=` followed by the same string
   - Events: tick **Sent, Delivered, Opened, First opening, Clicked, Soft bounce, Hard bounce, Invalid email, Deferred, Complaint (spam), Unsubscribed, Blocked, Error**
   - Use the **www** address exactly as above. The bare `jccffuta.org` answers with a redirect, and Brevo doesn't follow redirects, so nothing arrives.
   - Save, then send a test from the backoffice: the webhook's log in Brevo should show `200`. A `401` means the token in the URL doesn't match `BREVO_WEBHOOK_SECRET`; a `503` means the variable isn't set in Vercel yet (redeploy after adding it).
   - **Health check:** open the same URL (with `?token=…`) in a browser. It shows whether the token is accepted, whether events can be saved (migrations 0003 and 0005), how many events are stored and when the last one arrived. "No event has ever been stored" means Brevo isn't reaching the site.
   - **End-to-end test without sending an email:** `npm run test:brevo-webhook` posts one fake "delivered" event to the live webhook (secret from `.env.local`, sent in a header, never printed), then shows the health check. The event is tagged `test` and goes to `webhook-test@example.com` with a made-up message id, so it can't match a campaign or a person: it's stored as one unmatched event and changes no numbers. Add `-- --url=https://…` to test a preview deployment.
   - Vercel → the project → Logs, filtered on `brevo webhook`, says why a post was turned away (wrong token, no token, database missing).
   - **Campaigns sent before the webhook worked show 0 views and 0 clicks**, because Brevo posts each event only once. Brevo keeps events for 90 days: `npm run backfill:brevo` shows what it would add (nothing changes), and `npm run backfill:brevo -- --apply` adds them. Safe to run again; events already stored are skipped. Hard bounces it adds mark those subscribers as bounced, as the webhook would have.
9. Check that open and click tracking is on for transactional email (Transactional → Settings → *Tracking*: both ticked). Opens are shown as **Estimated views**: Apple Mail and some image proxies open every email by themselves, and some apps block the count. Clicks, deliveries, bounces and unsubscribes are exact.

**Scheduling.** In the confirm dialog choose *At a set time* (Lagos time). The daily job runs once a morning, between 6 and 7 AM (Vercel's free plan). On the scheduled day it hands the emails to Brevo with the exact time, so any time from 7 AM is exact; earlier times go out with the morning run. A schedule for later today is handed over as soon as you confirm. A scheduled send can be cancelled until its day; once Brevo holds the emails they can't be called back from the dashboard.

**Names.** Type `[First name]` or `[Full name]` in the subject, preview text, headline or message (or use **Name** in the editor toolbar). Each person sees their own name, tidied (“TOLU ADEYEMI” → “Tolu”, “Bro. John Okafor” → “John”); anyone without a name on file sees “friend”. Names come from the subscriber record or the list they were added from (the newsletter sign-up form doesn't ask for one), and the confirm dialog says how many people have none. *Copy as WhatsApp text* turns the tags into “friends”.

The JCCF badge in the email header and footer is loaded from `/brand/jccf-logo-160.png` on the live site, so it shows only once the site is deployed. Some email apps (mostly Outlook) hide images until the reader allows them; “JCCF FUTA” is text, so it shows anyway.

**Attached files.** Under *Attached files* in the editor, add up to 5 files (PDF, Word, Excel, PowerPoint, text, image or ZIP, 10 MB each). They're stored in Supabase Storage, in a public bucket `newsletter-files` that's created the first time someone uploads, and they show at the end of the email as a card with a **Download** link. They aren't real email attachments, because those make a bulk send heavy and more likely to land in spam. Anyone with a file's link can open it: the links contain a random id, so they can't be guessed, but don't attach anything private. Removing a file from a draft doesn't delete it from Storage (Supabase → Storage → `newsletter-files`).

**"Email is not valid in to in messageVersions".** Brevo refuses a whole send over one address it doesn't accept. Test sends go to every row in `public.executives`, so a row that isn't a real address (such as a leftover `<email>` placeholder) breaks them. Rows like that are now skipped and named in the test-send message: fix or delete them in the SQL editor. For real sends, addresses are checked before sending, and if Brevo still refuses one, the batch is split until that address is found; it's marked *Failed* and everyone else still gets the email.

**Email lists** (`/backoffice/lists`): groups for letters to fewer people, such as unit coordinators. Make a list, add people by typing or pasting addresses, from a CSV, from another list, or all subscribers; combine lists into a new one. Each person's page (click an address on Subscribers) shows their lists and every message they got. Being on a list never overrides an unsubscribe.

Each email's footer has the person's own unsubscribe link (`/unsubscribe`). Unsubscribed, bounced and spam-marked addresses are never emailed again; a hard bounce or a spam report through the webhook marks the address automatically.

## 7. YouTube (video sermons)

The channel ID is preset (`UCKBys_fv2AYhOVQ81RP0qug`). Optional key: Google Cloud → enable *YouTube Data API v3* → API key restricted to that API → `YOUTUBE_API_KEY`. With it, the site gets playlists and automatic live detection (only in the programme time windows set in Site settings, cached 15 minutes, which stays inside the free quota). The **We're live** switch at `/backoffice/content` always works, with or without a key.

“Latest sermons” never lists YouTube Shorts or teasers (anything 3 minutes or shorter, or with a /shorts/ link). Optional: put sermons in their own playlist and set its ID (`PL…`, from the playlist's link) as `YOUTUBE_SERMONS_PLAYLIST_ID`; then only that playlist is listed. Without an API key only the newest 15 uploads are read, so after Shorts are removed the list can be short: the key or the playlist helps.

Videos are embedded "lite": a thumbnail first, and the youtube-nocookie player loads only after a tap.

## 8. Cloudinary (audio sermons and newsletter photos)

Free plan, no card: **25 credits a month**, shared between storage and delivery (1 credit ≈ 1 GB). A 45-minute sermon at 64 kbps mono is about 22 MB, so the free plan covers roughly a thousand full plays or downloads a month. Watch *Usage* in the dashboard. If credits run out, delivery pauses until the next month; nothing is billed. Older sermons will later move to the Internet Archive to free credits; the site accepts any https audio link, so only the link in Sanity changes.

**Audio only.** The largest file the free plan accepts is 100 MB, so videos stay on YouTube; big recordings are made smaller in the browser before they upload (below).

1. Sign up at cloudinary.com with the shared Household account → note the **cloud name** → `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`. API key and secret (Settings → API Keys) → `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (server only). The newsletter editor uses them to upload photos (to `newsletter/YYYY-MM`); the secret never leaves the server.
2. That's all the setup: sermons are uploaded from the backoffice.
3. For each sermon:
   - Any recording up to **250 MB** works: MP3, M4A, AAC, WAV, OGG, Opus, or a video (MP4, MOV, WebM; only its sound is uploaded, so add the YouTube link for the picture). An MP3 under 100 MB goes up as it is. Anything else is first made into an MP3 **in the browser** (step 1, *Preparing your audio*, with a Cancel button), then uploaded (step 2): mono, 96 kbps up to 2 h 10 min, 64 kbps up to 3 h 15 min, 48 kbps beyond, always under 95 MB. It takes a few minutes for a long service; use a laptop for big files (phones get a warning first). If a device can't do it, export an MP3 yourself: **64 kbps mono** (Audacity: Tracks → Mix → *Mix Stereo Down to Mono*, then File → Export → MP3, *Constant* 64 kbps; or `ffmpeg -i recording.wav -ac 1 -b:a 64k sermon.mp3`).
   - Backoffice → **Sermons** → *Add sermon*: title, preacher, date, YouTube link, then *Choose the audio file*. The file goes straight from the browser to Cloudinary (`sermons/audio/YYYY-MM-DD-title`), in pieces, with a progress bar. If the connection drops it tries again by itself, then pauses with a **Retry** button that carries on where it stopped. Length and file size fill in by themselves. Press **Publish sermon**: it's on the site within a minute.
   - Files over 250 MB are refused before anything happens: trim the recording or export an MP3 first. Only a finished MP3 is ever uploaded, never part of one.
   - The converter is ffmpeg.wasm (single-thread, in a Web Worker), served by the site itself from `/ffmpeg/`: `npm run build` copies it from `node_modules` (scripts/copy-ffmpeg.mjs; not committed, 31 MB). Only the sermon upload page loads it, and only when a file needs converting.
   - The Studio's *Audio (MP3) link* still takes any https link, e.g. a file already on Cloudinary or the Internet Archive.

The sermon page plays the file with the browser's own player (nothing downloads until someone presses play) and has a *Download MP3* button.

**Sermon cards in newsletters.** The editor's *Sermon* block shows the YouTube thumbnail, cropped to 16:9 as a JPG through Cloudinary's *fetch* feature. In Settings → Security, make sure **Fetched URL** is not ticked under *Restricted media types* (and, if *Allowed fetch domains* is filled in, add `i.ytimg.com`). If fetch is blocked, the email shows a broken image: send a test after the first sermon card.

## 9. Telegram (optional)

A Sermon or Gallery album can show one Telegram channel post. In the Studio, fill *Telegram post* with the part after `t.me/` in the post's link, e.g. `jccffuta/123`. Never paste a Telegram file download link: they expire.

## 10. Giving (bank transfer)

Giving is by bank transfer only. The account on `/give` and in the Home give section comes from **Studio → Give settings** (account number, account name, bank). An owner can change it there; the site updates within five minutes.

`npm run seed:give` creates that document with the official account if it doesn't exist yet (needs `SANITY_API_WRITE_TOKEN`). It never overwrites what is already in the Studio.

## 11. Backups (weekly, encrypted, private repo)

Every Monday, the workflow `.github/workflows/backup.yml` in this repo dumps the Supabase database and exports the Sanity dataset, **encrypts** both with age, and pushes the encrypted file to the **private** repo `jccf-futa/jccf-backups`. It keeps the last 12 weeks.

This repo is public, and so are its Actions logs. The workflow never prints data, encrypts before anything leaves the job, and **never uploads backups as workflow artifacts** (they contain prayer requests).

1. **Key pair.** On your own computer: `bash scripts/generate-backup-key.sh`. It writes the key to `~/jccf-backup-key.txt` (outside the repo) and prints only the **public** key (`age1…`). Copy the file's contents into the JCCF password manager, shared with the owners, then delete the file. Without the private key no backup can be opened.
2. **Private repo.** github.com/organizations/jccf-futa → New repository → `jccf-backups`, **Private**, tick "Add a README" (the workflow needs a first commit).
3. **Deploy key** (lets this repo's workflow push to that one repo, and nothing else). On your computer: `ssh-keygen -t ed25519 -N "" -C jccf-backups -f ~/jccf-backups-deploy`. In **jccf-backups** → Settings → Deploy keys → Add deploy key → title "backup workflow", paste the contents of `~/jccf-backups-deploy.pub`, tick **Allow write access**.
4. **Secrets**, in **this** repo (`JCCF-FUTA/JCCF-Website`) → Settings → Secrets and variables → Actions → New repository secret:
   - `SUPABASE_DB_URL`: Supabase → **Connect** (top bar) → **Session pooler** connection string, with the database password filled in. GitHub's runners need the pooler; the direct connection is IPv6 only.
   - `SANITY_PROJECT_ID`: sanity.io/manage → the project → Project ID.
   - `SANITY_BACKUP_TOKEN`: sanity.io/manage → API → Tokens → Add API token, permission **Viewer**.
   - `AGE_PUBLIC_KEY`: the `age1…` line the script printed.
   - `BACKUPS_DEPLOY_KEY`: the contents of the **private** file `~/jccf-backups-deploy` (no `.pub`). Then delete both deploy-key files from your computer.
5. **Test.** This repo → Actions → *Weekly backup* → **Run workflow**. When it's green, jccf-backups has a new file in `backups/`.

GitHub pauses scheduled workflows in a public repo after 60 days without any commit. If that happens, Actions shows a banner: press *Enable workflow*.

To open a backup: `age -d -i jccf-backup-key.txt backups/2026-12-07.tar.gz.age | tar -xz`. Restore Supabase with `psql` (roles.sql, then schema.sql, then data.sql). Import Sanity with `npx sanity dataset import sanity-production.ndjson production`.

The Sanity export holds every document but not the image files themselves, which stay in Sanity. A few times a year, someone with Sanity access can also run `npx sanity dataset export production` on a computer for a copy with images.

---

## Handover (each new executive)

The backoffice belongs to the **shared Household Google account**, so handover is mostly passing that account on:
1. Change the passwords and recovery phone/email of the Household Google account and the official PRO Google account to the incoming executive's and incoming PRO's, and turn on 2-step verification for them. The PRO account stays the same address for every PRO, so nothing changes in `public.executives`.
2. Re-point the Cloudflare Email Routing forwards (pro@, gensec@, info@) to the new office holders.
3. Hand over the backup private key (password manager).
4. If the developer changes, swap their row in `public.executives` (`supabase/snippets/add_executive.sql`) and their Google test user (§4b step 3).
5. Sanity, Vercel, Cloudflare, Resend, Brevo, Cloudinary and GitHub: make sure the Household account (or the role emails) own them, and remove anyone leaving.
6. Update the Leadership page: in the backoffice, open **Contact lists → Start new session**. Type the new generation and session (the next ones are suggested) and check what changes before you confirm. Everyone on the old session's lists becomes past; nothing is deleted. You can tick a box to copy the outgoing Household Executives and Presidents to Alumni with their positions. Then add the new Household Executives (by hand, or with *Import spreadsheet* on that list). The public Leadership page shows them as you add them.

Full checklist: the PRD ("Handover checklist").
