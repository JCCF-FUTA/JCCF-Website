-- JCCF FUTA website: scholarships and internships (/scholarships, /backoffice/scholarships, SCHOLARSHIPS.md).
-- Run after 0013. Non-destructive and safe to run again: it adds tables, columns, views and functions, and
-- widens two check constraints. No table is dropped or rewritten.
--
-- Run it in the Supabase dashboard → SQL Editor → New query → paste this file → Run.
--
-- Contents: 1. sources · 2. watchlist · 3. opportunities · 4. who wants the Monday email · 5. settings ·
-- 6. the Monday digest in the automatic emails · 7. RLS (executives only) · 8. the public views.

-- ═════════════ 1. Sources the daily job checks for new opportunities ═════════════
create table if not exists public.scholarship_sources (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (char_length(btrim(name)) between 1 and 120),
  url              text not null unique check (url ~ '^https?://' and char_length(url) <= 500),
  kind             text not null default 'page' check (kind in ('rss', 'page')),
  active           boolean not null default true,
  check_every_days int not null default 1 check (check_every_days between 1 and 30),
  last_checked_at  timestamptz,
  last_result      text check (last_result is null or char_length(last_result) <= 500),  -- plain words: "Found 3 new, 1 already known"
  notes            text check (notes is null or char_length(notes) <= 1000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- ═════════════ 2. Watchlist: scholarships that come back every year ═════════════
-- The CSV import uses exactly: name, fields, levels, min_cgpa, usual_opening, amount, other_requirements, source.
-- min_cgpa is text: the lists say things like "Any" or "2.40 (or 3.00 on a 4.00 scale)".
create table if not exists public.scholarship_watchlist (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null check (char_length(btrim(name)) between 1 and 200),
  aliases            text[] not null default '{}',     -- for matching found items: "NLNG", "Nigeria LNG"
  fields             text check (fields is null or char_length(fields) <= 200),
  levels             text[] not null default '{}' check (levels <@ array['100L', '200L', '300L', '400L', '500L', 'Any']),
  min_cgpa           text check (min_cgpa is null or char_length(min_cgpa) <= 120),
  usual_opening      text check (usual_opening is null or char_length(usual_opening) <= 60),  -- "November-December"
  opening_months     int[] not null default '{}' check (opening_months <@ array[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
  amount             text check (amount is null or char_length(amount) <= 200),
  other_requirements text check (other_requirements is null or char_length(other_requirements) <= 500),
  official_url       text check (official_url is null or (official_url ~ '^https?://' and char_length(official_url) <= 500)),
  source             text check (source is null or char_length(source) <= 200),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create unique index if not exists scholarship_watchlist_name_idx on public.scholarship_watchlist (lower(btrim(name)));

-- ═════════════ 3. Opportunities: suggested by the daily job or added by hand, approved by an executive ═════════════
create table if not exists public.opportunities (
  id                uuid primary key default gen_random_uuid(),
  type              text not null default 'scholarship' check (type in ('scholarship', 'internship', 'fellowship', 'grant')),
  title             text not null check (char_length(btrim(title)) between 1 and 200),
  sponsor           text check (sponsor is null or char_length(sponsor) <= 200),
  levels            text[] not null default '{}' check (levels <@ array['100L', '200L', '300L', '400L', '500L', 'Any']),
  fields            text check (fields is null or fields in ('stem', 'all')),
  min_cgpa          text check (min_cgpa is null or char_length(min_cgpa) <= 120),
  amount            text check (amount is null or char_length(amount) <= 200),
  opens_on          date,
  deadline          date,
  rolling           boolean not null default false,
  official_url      text check (official_url is null or (official_url ~ '^https?://' and char_length(official_url) <= 500)),
  found_at_url      text check (found_at_url is null or (found_at_url ~ '^https?://' and char_length(found_at_url) <= 500)),
  summary           text check (summary is null or char_length(summary) <= 700),              -- our own words, 2–3 sentences
  eligibility_notes text check (eligibility_notes is null or char_length(eligibility_notes) <= 700),
  -- For the executives only (never public): a short excerpt of what was found, and any dates seen in it.
  excerpt           text check (excerpt is null or char_length(excerpt) <= 200),
  dates_found       text check (dates_found is null or char_length(dates_found) <= 200),
  status            text not null default 'suggested' check (status in ('suggested', 'approved', 'rejected', 'expired')),
  reject_reason     text check (reject_reason is null or char_length(reject_reason) <= 300),
  watchlist_id      uuid references public.scholarship_watchlist (id) on delete set null,
  source_id         uuid references public.scholarship_sources (id) on delete set null,
  found_at          timestamptz not null default now(),
  approved_by       text,
  approved_at       timestamptz,
  updated_at        timestamptz not null default now(),
  -- Normalised official (or found) link + normalised title: the same opportunity is never suggested twice.
  dedupe_key        text not null unique check (char_length(dedupe_key) <= 800),
  -- Nothing goes live without the sponsor's link, our summary, and a deadline or "rolling".
  constraint opportunities_approved_check check (status <> 'approved' or (official_url is not null and summary is not null and (deadline is not null or rolling)))
);
create index if not exists opportunities_status_idx on public.opportunities (status, found_at desc);

-- ═════════════ 4. Who wants "new scholarships every Monday" ═════════════
alter table public.newsletter_subscribers add column if not exists scholarships_opt_in boolean not null default false;
alter table public.contacts add column if not exists scholarships_opt_in boolean not null default false;

-- The scholarships sign-up and "Manage your emails": by rpc, so the address travels in the request body,
-- never in a URL (see 0007). Server only.
create or replace function public.newsletter_set_scholarships(p_email text, p_on boolean)
returns void language sql security invoker set search_path = public as $$
  update public.newsletter_subscribers set scholarships_opt_in = p_on where email = p_email::citext;
$$;
create or replace function public.contact_set_scholarships(p_email text, p_on boolean)
returns void language sql security invoker set search_path = public as $$
  update public.contacts set scholarships_opt_in = p_on where email = p_email::citext and deleted_at is null;
$$;
create or replace function public.contact_scholarships_by_email(p_email text)
returns boolean language sql stable security invoker set search_path = public as $$
  select coalesce(bool_or(c.scholarships_opt_in), false) from public.contacts c where c.email = p_email::citext and c.deleted_at is null;
$$;
-- The /scholarships sign-up, for an address already known: turns the Monday email on. Someone who had
-- unsubscribed is active again for the scholarships email only (not the newsletter). Bounced or spam-marked
-- addresses stay as they are. Returns true when it was newly turned on.
create or replace function public.newsletter_join_scholarships(p_email text)
returns boolean language sql volatile security invoker set search_path = public as $$
  with joined as (
    update public.newsletter_subscribers set
      scholarships_opt_in = true,
      on_newsletter = case when status = 'unsubscribed' then false else on_newsletter end,
      unsubscribed_at = case when status = 'unsubscribed' then null else unsubscribed_at end,
      consent_at = case when status = 'unsubscribed' then now() else consent_at end,
      status = case when status = 'unsubscribed' then 'active' else status end
    where email = p_email::citext and (status = 'unsubscribed' or (status = 'active' and not scholarships_opt_in))
    returning 1
  )
  select exists (select 1 from joined);
$$;
revoke all on function public.newsletter_join_scholarships(text) from public, anon, authenticated;
grant execute on function public.newsletter_join_scholarships(text) to service_role;
revoke all on function public.newsletter_set_scholarships(text, boolean) from public, anon, authenticated;
revoke all on function public.contact_set_scholarships(text, boolean) from public, anon, authenticated;
revoke all on function public.contact_scholarships_by_email(text) from public, anon, authenticated;
grant execute on function public.newsletter_set_scholarships(text, boolean) to service_role;
grant execute on function public.contact_set_scholarships(text, boolean) to service_role;
grant execute on function public.contact_scholarships_by_email(text) to service_role;

-- ═════════════ 5. Settings (one row): the starter list PDF ═════════════
create table if not exists public.scholarship_settings (
  id                boolean primary key default true check (id),
  -- Dr B. M. Macaulay's list of 20 national undergraduate scholarships, on Cloudinary. The card on
  -- /scholarships stays hidden until this is set.
  starter_pdf_url   text check (starter_pdf_url is null or (starter_pdf_url ~ '^https://' and char_length(starter_pdf_url) <= 500)),
  last_nudge_on     date,   -- the 1st/15th watchlist reminder to the executives: sent once that day
  updated_by        text,
  updated_at        timestamptz not null default now()
);
insert into public.scholarship_settings (id) values (true) on conflict (id) do nothing;

-- ═════════════ 6. The Monday digest in the automatic emails ═════════════
alter table public.automation_settings add column if not exists scholarships_on boolean not null default true;
alter table public.scheduled_messages drop constraint if exists scheduled_messages_kind_check;
alter table public.scheduled_messages add constraint scheduled_messages_kind_check
  check (kind in ('reminder', 'recap', 'birthday', 'birthday_admin_digest', 'new_month', 'new_year', 'holiday', 'gs_weekly', 'scholarship_digest', 'custom'));

-- ═════════════ 7. RLS and grants: executives only ═════════════
do $$
declare t text;
begin
  foreach t in array array['scholarship_sources', 'scholarship_watchlist', 'opportunities', 'scholarship_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, public', t);
    execute format('drop policy if exists "executives only" on public.%I', t);
    execute format('create policy "executives only" on public.%I for all to authenticated using (public.is_executive()) with check (public.is_executive())', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end $$;

-- ═════════════ 8. What the public page may read ═════════════
-- The public (anon key) sees approved opportunities that haven't closed, and the watchlist's display fields,
-- and nothing else: RLS limits the rows, column grants limit the columns. Sources, excerpts, dates found,
-- suggestions, rejected items and who approved what stay with the executives.
drop policy if exists "public reads open opportunities" on public.opportunities;
create policy "public reads open opportunities" on public.opportunities for select to anon
  using (status = 'approved' and (deadline is null or deadline >= (now() at time zone 'Africa/Lagos')::date));
grant select (id, type, title, sponsor, levels, fields, min_cgpa, amount, opens_on, deadline, rolling, official_url, summary, eligibility_notes, status, approved_at, updated_at)
  on public.opportunities to anon;

drop policy if exists "public reads the watchlist" on public.scholarship_watchlist;
create policy "public reads the watchlist" on public.scholarship_watchlist for select to anon using (true);
grant select (id, name, fields, levels, min_cgpa, usual_opening, opening_months, amount, other_requirements, official_url, updated_at)
  on public.scholarship_watchlist to anon;

drop policy if exists "public reads the starter list" on public.scholarship_settings;
create policy "public reads the starter list" on public.scholarship_settings for select to anon using (true);
grant select (id, starter_pdf_url) on public.scholarship_settings to anon;

-- The views run as the caller (security_invoker), so the rules above apply to them too.
create or replace view public.public_opportunities with (security_invoker = true) as
  select id, type, title, sponsor, levels, fields, min_cgpa, amount, opens_on, deadline, rolling, official_url, summary, eligibility_notes, approved_at, updated_at
  from public.opportunities
  where status = 'approved' and (deadline is null or deadline >= (now() at time zone 'Africa/Lagos')::date);
create or replace view public.public_scholarship_watchlist with (security_invoker = true) as
  select id, name, fields, levels, min_cgpa, usual_opening, opening_months, amount, other_requirements, official_url, updated_at
  from public.scholarship_watchlist;
revoke all on public.public_opportunities, public.public_scholarship_watchlist from public;
grant select on public.public_opportunities, public.public_scholarship_watchlist to anon, authenticated, service_role;
