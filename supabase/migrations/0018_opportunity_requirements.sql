-- JCCF FUTA website: what each opportunity asks for, and watching through opportunity sites. Run after 0017.
-- Non-destructive and safe to run again: it adds columns, grants and widens one view (new columns at the
-- end). Nothing is dropped, deleted or retyped.
--
-- Run it in the Supabase dashboard → SQL Editor → New query → paste this file → Run.

-- ═════════════ 1. What to prepare, how to apply ═════════════
-- From the opportunities file (19 Dec 2026). Public information, in our own words; shown on /scholarships.
-- requirements_source says where it was read ("Read on the official page 16 Dec 2026"); executives only.
alter table public.opportunities
  add column if not exists documents_required  text check (documents_required is null or char_length(documents_required) <= 1200),
  add column if not exists how_to_apply        text check (how_to_apply is null or char_length(how_to_apply) <= 600),
  add column if not exists key_requirements    text check (key_requirements is null or char_length(key_requirements) <= 900),
  add column if not exists requirements_source text check (requirements_source is null or char_length(requirements_source) <= 300);

-- ═════════════ 2. Watching ═════════════
-- 'official': the watcher reads the sponsor's page (watch_url). 'aggregator': no official page was found,
-- so it reads the opportunity sites in watch_urls and looks only at the text around watch_query.
alter table public.opportunities
  add column if not exists watch_mode  text not null default 'official' check (watch_mode in ('official', 'aggregator')),
  add column if not exists watch_query text check (watch_query is null or char_length(watch_query) <= 120),
  add column if not exists watch_urls  text[] not null default '{}' check (cardinality(watch_urls) <= 5);

-- ═════════════ 3. Public view ═════════════
grant select (documents_required, how_to_apply, key_requirements) on public.opportunities to anon;
create or replace view public.public_opportunities with (security_invoker = true) as
  select id, type, title, sponsor, levels, fields, min_cgpa, amount, opens_on, deadline, rolling, official_url, summary, eligibility_notes, approved_at, updated_at,
         last_checked_at, field_of_study, documents_required, how_to_apply, key_requirements
  from public.opportunities
  where status = 'approved' and (deadline is null or deadline >= (now() at time zone 'Africa/Lagos')::date);
grant select on public.public_opportunities to anon, authenticated, service_role;
