# Scholarships and internships

`/scholarships` lists open scholarships, internships, fellowships and grants for FUTA students. The
executives run it from **Backoffice → Scholarships** (under Newsletters).

## How it works

1. **Finding.** The daily job (`/api/cron/daily`, 6 AM Lagos; no extra cron) checks up to 5 sources that
   are due, the longest-unchecked first. Each request has a 10-second timeout and the user agent
   `JCCF-FUTA-ScholarshipBot (+https://www.jccffuta.org)`, and robots.txt is read first. If robots.txt
   says no, the source isn't read; if it can't be read, the source is tried again the next day.
   Feeds give their items; web pages give their links and headings. Only items about a scholarship,
   internship, fellowship, grant, bursary or award that look relevant to Nigerian undergraduates are
   kept. Postgraduate-only, foreign-citizens-only and pay-to-apply schemes are skipped.
2. **What is stored.** Only the title, the link, an excerpt of at most 200 characters (executives
   only) and any dates seen, as a *suggestion*. Fetched text is turned into plain text and never shown
   as HTML. The same opportunity is never suggested twice (same link and title, or the same title).
   A suggestion that matches a watchlist name or alias is marked and pinned to the top.
3. **Approving.** Nothing reaches the site until an executive gives it a type, the sponsor's own link,
   a deadline (or *Rolling*), levels and a 2–3 sentence summary in our own words. The form warns when
   the official link is on the same website it was found on, and when the deadline has passed.
4. **Expiry.** An approved item leaves the site the day after its deadline.
5. **Watchlist reminder.** On the 1st and the 15th, the executives get an email listing the watchlist
   scholarships that usually open that month, each with an *Add it now* link that fills in the form.
6. **Monday email.** At 7 AM Lagos, to everyone who asked for it: new this week, closing in the next 14
   days, usually opens this month, and the safety line. If nothing is new and nothing closes, no email
   goes. It's one of the automatic emails, so it follows test mode, has its own switch, appears in
   *Next 30 days*, and waits for the next day when the daily limit is reached.

The public page reads only the views `public_opportunities` and `public_scholarship_watchlist`, with the
public key. RLS and column grants mean suggestions, excerpts, sources and who approved what never reach
it. The finder runs only in the daily job (which needs `CRON_SECRET`) or through *Test this source now*
in the backoffice, for executives only.

## Setting it up

1. **Run the migration**: Supabase dashboard → SQL Editor → New query → paste
   `supabase/migrations/0014_scholarships.sql` → Run. It only adds tables, columns, views and functions,
   and it is safe to run twice. Until it's in, the public page shows "No open opportunities right now",
   and the automatic emails carry on without the Monday email.
2. **Import the watchlist.** Backoffice → Scholarships → Watchlist → *Import or export the watchlist* →
   choose `scholarship-watchlist.csv` → Import. The columns must be exactly `name, fields, levels,
   min_cgpa, usual_opening, amount, other_requirements, source`. `usual_opening` becomes months
   ("November-December" → November and December; "Flexible" → no set month). The names to match by
   ("NLNG", "SPDC", "Shell") are worked out from each name; edit them under *Also known as*. Importing
   again updates entries with the same name.
3. **Upload the starter list.** Watchlist tab → *Starter list (PDF)* → choose Dr B. M. Macaulay's PDF →
   Save. It goes to Cloudinary (`jccf/scholarships/macaulay-starter-list`), and the card appears on
   /scholarships. Cloudinary blocks PDF delivery on new free accounts: if the link shows an error, turn
   on *Allow delivery of PDF and ZIP files* in Cloudinary → Settings → Security. You can also paste
   a link instead.
4. **Add sources** under *Sources*: a name, the web address, and whether it's a feed (RSS or Atom) or a
   web page. Use *Test this source now* to see what it would find (nothing is saved). Sources can be
   imported and exported as CSV (`name, url, kind, active, check_every_days, notes`).
5. **The announcement.** `npm run draft:scholarships -- --apply` saved the announcement as a newsletter
   draft ("New on jccffuta.org: scholarships and internships for FUTA students"). Review it in
   Newsletters, send yourself a test, and send it.

No new environment variables. Cloudinary (already set up) is used for the PDF upload.

## The seed file and the "is it open?" watcher

**Import** (after migration `0015_opportunity_watch.sql`): put the file at `data/opportunities-seed.csv`
(or leave it as `jccf-opportunities-seed.csv` at the top of the project), then

```
npx tsx scripts/import-opportunities.ts            # dry run: what would change
npx tsx scripts/import-opportunities.ts --apply    # writes
```

Rows are matched on type + title, so running it again changes nothing. Every new row is a **draft**
(not on the site). "Open to FUTA: No" rows are reference only: hidden, never watched. Drafts already there
take the file's values; published, expired and rejected ones are left alone. It reads
`NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SECRET_KEY` from `.env.local`.

**Backoffice → Scholarships → All opportunities**: filters for type, status (draft / published / expired),
open to FUTA and "needs a link"; what the watcher last saw and when; your "checked" note; "Use this date"
when the watcher saw a deadline on the page; *Watching* to point it at the sponsor's page about the
programme (a home page says little); *Publish* opens the form filled in. You still read the official page
and press publish: the watcher never publishes anything.

**The watcher** runs inside the daily job (no new cron): up to 15 opportunities a day that are due, at most
one per site, 3 at a time, 8 seconds each, within what's left of the job's minute. Each check: robots.txt
first; then the page, as `JCCFFUTA-OpportunityWatch/1.0 (+https://www.jccffuta.org)`, with no cookies or
log-in, asking "changed since?" when it can, at most 3 redirects. The signal (open, closed, changed,
unreachable, unknown) comes from plain rules in `lib/opportunities/signal.ts`; the phrase that decided it is
kept for the backoffice only. Next check: daily near a deadline (21 days) or the usual window (in it, or
starting within 30 days); monthly when it closed this year and the window is over 3 months away; weekly
otherwise. Three unreachable checks in a row make it "check by hand" (monthly, and in the digest once).
One email to the executives lists what just opened, what changed and what needs checking by hand; none
when nothing did. Published items expire the day after their deadline (Lagos time); rolling ones never do.

See what it would record, without writing or emailing:

```
npx tsx scripts/watch-opportunities.ts --dry-run --limit 5
```
