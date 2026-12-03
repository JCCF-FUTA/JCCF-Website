# Setting up the services

Every service the JCCF FUTA website uses, in the order to set them up. All of them are on free plans.

**Two rules for every account**

1. **Sign up with a role email** (pro@, gensec@, info@jccffuta.org), never a personal one, so access passes with the office at handover.
2. **No payment card on any JCCF account.** Then a free limit can only pause a service, never bill JCCF. This is why Cloudflare R2 is not used: it needs a card.

The repo is **public**. Keys go in `.env.local` on your computer (never committed) and in Vercel's environment variables. Every variable is listed in `.env.example`. Only `NEXT_PUBLIC_` variables are safe for the browser; every other key is secret and server only.

What each service does:

| Service | Job |
| --- | --- |
| Spaceship | Domain registrar for jccffuta.org (nothing else is set there) |
| Cloudflare | DNS, Email Routing (receiving mail), Turnstile (form spam check) |
| Vercel (Hobby) | Hosting |
| Sanity | Content and the Studio at `/studio` |
| Supabase | Private form data: prayer requests, messages, subscribers, payment log, staff login |
| Resend | Emails the site sends: staff alerts, "you're subscribed" |
| Brevo | Newsletter list and newsletter sending |
| YouTube | Video sermons (embedded on each sermon page) |
| Cloudinary | Audio sermons (MP3) |
| Telegram | Optional: a channel post shown on a sermon or gallery album |
| Paystack | Online giving |
| GitHub (private repo) | Weekly encrypted backups |

Not used: Cloudflare R2, Spotify, SoundCloud, Vimeo. Don't add them.

---

## 1. Domain and Cloudflare

jccffuta.org is **registered at Spaceship**, and its **DNS is on Cloudflare**: Spaceship's nameservers for the domain point to the two Cloudflare nameservers. Add every DNS record in Cloudflare, never in Spaceship.

1. Cloudflare → *Add a site* → jccffuta.org (Free plan). Copy the two nameservers it gives you.
2. Spaceship → Domain list → jccffuta.org → *Nameservers* → *Custom* → paste the two Cloudflare nameservers. Wait for Cloudflare to say the site is active (minutes to a few hours).
3. **Email Routing (receiving only).** Cloudflare → Email → *Email Routing* → enable. It adds its own MX and SPF records on the root domain. Add routes: pro@, gensec@, info@jccffuta.org, each forwarding to the current office holder's inbox. At handover, change where they forward.
4. **Turnstile.** Cloudflare → Turnstile → *Add site* → jccffuta.org (and `localhost` for testing) → `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`.

### DNS rules (read before adding any email record)

- **Never add an MX record on the root jccffuta.org** for Resend or Brevo. The root MX belongs to Cloudflare Email Routing; another MX there breaks receiving mail. Resend's MX on the **`send.`** subdomain is fine.
- **Only one SPF record may exist per name.** If a service asks for an SPF `TXT` record on a name that already has one, don't add a second: merge the `include:`s into the existing record. For example, the root record from Email Routing plus a Brevo include becomes one record:
  `v=spf1 include:_spf.mx.cloudflare.net include:spf.brevo.com ~all`
  Use the exact includes each dashboard shows you.
- Email records (MX, TXT, DKIM `CNAME`s) must be **DNS only** (grey cloud), never proxied.
- Add a DMARC record once, on `_dmarc`: `v=DMARC1; p=none; rua=mailto:pro@jccffuta.org`. Gmail and Yahoo expect it from senders.

## 2. Vercel (hosting)

1. Import the GitHub repo into Vercel (Hobby plan) with the PRO role account.
2. Add the environment variables from `.env.example` (Production and Preview). Set `NEXT_PUBLIC_SITE_URL=https://jccffuta.org` and `CRON_SECRET` to a long random string. `vercel.json` runs a weekly keep-alive so the free Supabase project never pauses.
3. Domains → add jccffuta.org and www.jccffuta.org, then add the records Vercel shows in Cloudflare.

## 3. Sanity (content)

1. Create a project at sanity.io/manage → note the **Project ID**; dataset `production` → `NEXT_PUBLIC_SANITY_PROJECT_ID`, `NEXT_PUBLIC_SANITY_DATASET`.
2. API → CORS origins: add `http://localhost:3000` and `https://jccffuta.org` (allow credentials).
3. Members: site owners (PRO, General Secretary) as **Administrator**; Publicity and media team as **Editor**. Only Administrators can publish *Give settings*.
4. API → Webhooks: URL `https://jccffuta.org/api/revalidate`, all document types, create/update/delete, set a secret, and put the same value in `SANITY_REVALIDATE_SECRET`. Published changes then show within a minute.
5. API → Tokens → *Add API token*, permission **Editor** → `SANITY_API_WRITE_TOKEN` (server only). The admin dashboard uses it to edit fellowships and the live banner.
6. Open `/studio`, fill in **Site settings** and **Give settings**, then add programmes and leaders.
7. Open `/backoffice/fellowships` and press **Copy all into Sanity** once. That copies `content/fellowships.csv` with logos and photos. From then on, fellowships are added and edited at `/backoffice/fellowships`.

## 4. Supabase (private form data and staff login)

1. Create a project (free) → SQL editor → run `supabase/migrations/0001_init.sql`, then `0002_newsletters.sql`, in that order.
2. Project Settings → API Keys → `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_…`) and `SUPABASE_SECRET_KEY` (`sb_secret_…`, server only). Older projects' `anon` and `service_role` keys also work, as `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`.
3. Authentication → Users → add the staff (role emails), then give each a role with `supabase/snippets/add_staff_role.sql`, or directly in the SQL editor:
   ```sql
   insert into public.site_roles (user_id, role, label)
   select id, 'owner', 'PRO' from auth.users where email = 'pro@jccffuta.org';
   ```
   Roles: `owner` (PRO, General Secretary), `admin` (Publicity Unit), `treasurer` (payments, read-only).

Row-level security is on for every table. Prayer requests can be read only by `owner` accounts, and their text is never emailed.

What each role sees at `/backoffice`:

| Section | owner | admin | treasurer |
|---|---|---|---|
| Overview | ✓ | ✓ | ✓ |
| Fellowships: add, edit, logos, photos | ✓ | ✓ | |
| Pages & content: live banner, links into the Studio | ✓ | ✓ | |
| Newsletters (Brevo status) and Subscribers | ✓ | ✓ | |
| Contact messages | ✓ | ✓ | |
| Prayer requests | ✓ | | |
| Payments | ✓ | | ✓ |

## 5. Resend (emails the site sends)

Resend sends only two kinds of email: an alert to staff when a contact message or prayer request arrives, and a "Thanks, you're subscribed" note. Alerts say only *that* something arrived ("New prayer request"), with a link to `/backoffice`. **The text of a prayer request is never put in any email.** Contact alerts go to owners and admins, prayer alerts to owners only, to the emails of the accounts in Supabase `site_roles`.

1. Sign up at resend.com with the PRO role email (free: 100 emails a day).
2. Domains → *Add domain* → jccffuta.org. Resend sends from the **`send.`** subdomain: it shows an MX and an SPF `TXT` on `send`, and a DKIM `TXT` on `resend._domainkey`. Add them in Cloudflare (DNS only), then press *Verify*. Don't add anything on the root domain.
3. Leave **receiving off**. Cloudflare Email Routing receives mail.
4. API Keys → *Create API key* → permission **Sending access**, domain jccffuta.org → `RESEND_API_KEY`.
5. `RESEND_FROM="JCCF FUTA <info@jccffuta.org>"`.

## 6. Brevo (newsletter)

Newsletters are written and sent in Brevo (free: 300 emails a day), never from the site. When someone subscribes on the site, they are saved in Supabase first (the source of truth), then added to the Brevo list. If Brevo is down, the subscriber is kept, and `/backoffice/newsletters` has a button to send the ones that are waiting.

1. Sign up at brevo.com with the PRO role email. No card.
2. Senders, domains → *Domains* → add jccffuta.org → add the records Brevo shows in Cloudflare (DNS only). If it asks for SPF on the root, **merge** it into the existing SPF record (see the DNS rules above). Then add a sender, e.g. info@jccffuta.org.
3. Contacts → Lists → create a list, e.g. "Website subscribers". Its number is `BREVO_LIST_ID`.
4. SMTP & API → API keys → *Generate* → `BREVO_API_KEY` (server only).
5. If Brevo refuses the site's calls with an "unrecognised IP" error, turn off IP blocking under Security → Authorised IPs: Vercel has no fixed IP address.
6. To send: Campaigns → Create campaign → Email → choose the list → send yourself a test → send. Brevo adds the unsubscribe link; people unsubscribe there.

## 7. YouTube (video sermons)

The channel ID is preset (`UCKBys_fv2AYhOVQ81RP0qug`). Optional key: Google Cloud → enable *YouTube Data API v3* → API key restricted to that API → `YOUTUBE_API_KEY`. With it, the site gets playlists and automatic live detection (only in the programme time windows set in Site settings, cached 15 minutes, which stays inside the free quota). The **We're live** switch at `/backoffice/content` always works, with or without a key.

Videos are embedded "lite": a thumbnail first, and the youtube-nocookie player loads only after a tap.

## 8. Cloudinary (audio sermons)

Free plan, no card: **25 credits a month**, shared between storage and delivery (1 credit ≈ 1 GB). A 45-minute sermon at 64 kbps mono is about 22 MB, so the free plan covers roughly a thousand full plays or downloads a month. Watch *Usage* in the dashboard. If credits run out, delivery pauses until the next month; nothing is billed. Older sermons will later move to the Internet Archive to free credits; the site accepts any https audio link, so only the link in Sanity changes.

**Audio only.** The largest file the free plan accepts is 100 MB, so videos stay on YouTube.

1. Sign up at cloudinary.com with the PRO role email → note the **cloud name** → `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`. API key and secret (Settings → API Keys) → `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (server only). The site doesn't upload anything yet; they're kept for later.
2. Media Library → create the folder `sermons/audio`.
3. Settings → Users → invite **one** uploader from the media team with a Media Library role, not Admin.
4. For each sermon:
   - Export a **64 kbps mono MP3**. Audacity: Tracks → Mix → *Mix Stereo Down to Mono*, then File → Export → MP3, *Constant* 64 kbps. Or with ffmpeg: `ffmpeg -i recording.wav -ac 1 -b:a 64k 2026-12-06-walking-in-the-spirit.mp3`
   - Name it `YYYY-MM-DD-title-slug.mp3`.
   - Upload it to `sermons/audio`. Cloudinary files audio as a "video" resource, so the link looks like `https://res.cloudinary.com/<cloud>/video/upload/v123/sermons/audio/<file>.mp3`.
   - Copy the link. In the Studio → **Sermons** → the sermon → paste it into *Audio (MP3) link*, and the file size into *Audio file size (MB)*. Add the YouTube video ID too if there's a video.

The sermon page plays the file with the browser's own player (nothing downloads until someone presses play) and has a *Download MP3* button.

## 9. Telegram (optional)

A Sermon or Gallery album can show one Telegram channel post. In the Studio, fill *Telegram post* with the part after `t.me/` in the post's link, e.g. `jccffuta/123`. Never paste a Telegram file download link: they expire.

## 10. Paystack (online giving)

1. Apply with the JCCF registration documents (see the PRD risks). Put the **secret key** in `PAYSTACK_SECRET_KEY`.
2. Settings → API Keys & Webhooks → webhook URL `https://jccffuta.org/api/give/webhook`. Each successful charge is recorded in Supabase `payments`.
3. Givers return to `/give/thanks`, which verifies the payment on the server.

## 11. Backups (weekly, encrypted, private repo)

Every week, a GitHub Action in the **private** repo `jccf-futa/jccf-backups` dumps the Supabase database and exports the Sanity dataset, encrypts both, and commits the file to that private repo.

**Never put backups in this public repo**, not even as workflow artifacts: they contain prayer requests.

1. On your own computer, make an encryption key pair with [age](https://age-encryption.org): `age-keygen -o jccf-backup-key.txt`. The file holds the **private key**: keep it in the owners' password manager and nowhere else. Without it, no backup can be opened. The line starting `age1…` is the public key.
2. Create the private repo `jccf-futa/jccf-backups`. Settings → Secrets and variables → Actions → add:
   - `SUPABASE_DB_URL`: Supabase → Connect → **Session pooler** connection string, with the database password filled in. GitHub's runners need the pooler; the direct connection is IPv6 only.
   - `SANITY_PROJECT_ID`: the project ID.
   - `SANITY_BACKUP_TOKEN`: Sanity → API → Tokens → a **Viewer** token.
   - `AGE_PUBLIC_KEY`: the `age1…` public key.
3. In that repo, add `.github/workflows/backup.yml`:

   ```yaml
   name: Weekly backup
   on:
     schedule:
       - cron: '0 2 * * 1'   # Mondays 02:00 UTC (03:00 in Lagos)
     workflow_dispatch:
   permissions:
     contents: write
   jobs:
     backup:
       runs-on: ubuntu-latest
       steps:
         - uses: actions/checkout@v4
         - uses: supabase/setup-cli@v1
           with:
             version: latest
         - name: Dump Supabase
           env:
             SUPABASE_DB_URL: ${{ secrets.SUPABASE_DB_URL }}
           run: |
             mkdir -p work
             supabase db dump --db-url "$SUPABASE_DB_URL" -f work/roles.sql --role-only
             supabase db dump --db-url "$SUPABASE_DB_URL" -f work/schema.sql
             supabase db dump --db-url "$SUPABASE_DB_URL" -f work/data.sql --use-copy --data-only
         - name: Export Sanity
           env:
             SANITY_PROJECT_ID: ${{ secrets.SANITY_PROJECT_ID }}
             SANITY_BACKUP_TOKEN: ${{ secrets.SANITY_BACKUP_TOKEN }}
           run: |
             curl -fsS -H "Authorization: Bearer $SANITY_BACKUP_TOKEN" \
               "https://$SANITY_PROJECT_ID.api.sanity.io/v2025-10-01/data/export/production" \
               -o work/sanity-production.ndjson
         - name: Encrypt and keep the last 12 weeks
           env:
             AGE_PUBLIC_KEY: ${{ secrets.AGE_PUBLIC_KEY }}
           run: |
             sudo apt-get update -qq && sudo apt-get install -y -qq age
             mkdir -p backups
             tar -czf - -C work . | age -r "$AGE_PUBLIC_KEY" -o "backups/$(date -u +%F).tar.gz.age"
             rm -rf work
             ls backups/*.age | sort -r | tail -n +13 | xargs -r git rm -q --
         - name: Commit
           run: |
             git config user.name "github-actions[bot]"
             git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
             git add backups
             git commit -m "Backup $(date -u +%F)" || echo "Nothing new"
             git push
   ```
4. Actions → *Weekly backup* → **Run workflow** once to check it works.

To open a backup: `age -d -i jccf-backup-key.txt backups/2026-12-07.tar.gz.age | tar -xz`. Restore Supabase with `psql` (roles.sql, then schema.sql, then data.sql). Import Sanity with `npx sanity dataset import sanity-production.ndjson production`.

The Sanity export holds every document but not the image files themselves, which stay in Sanity. A few times a year, an owner can also run `npx sanity dataset export production` on a computer for a copy with images.

---

## Handover (each new executive)

Outgoing owners add the incoming PRO and General Secretary as owners in Sanity, Supabase (`site_roles`), Vercel, Cloudflare, Resend, Brevo, Cloudinary, Paystack and the backups repo; re-point the Email Routing forwards; hand over the backup private key; remove outgoing access the same week; update the Leadership page. Full checklist: the PRD ("Handover checklist").
