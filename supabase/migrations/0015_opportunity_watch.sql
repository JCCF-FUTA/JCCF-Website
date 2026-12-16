-- JCCF FUTA website: the opportunities seed import and the "is it open?" watcher (SCHOLARSHIPS.md).
-- Run after 0014. Non-destructive and safe to run again: it only adds columns, one table, an index, policies
-- and grants, and adds two columns to the end of the public view. Nothing is dropped, deleted or retyped.
--
-- Run it in the Supabase dashboard → SQL Editor → New query → paste this file → Run.

-- ═════════════ 1. Opportunities: the seed file's extra fields, and the watcher's state ═════════════
alter table public.opportunities
  add column if not exists reference_link     text check (reference_link is null or (reference_link ~ '^https?://' and char_length(reference_link) <= 500)),
  add column if not exists usual_window       text check (usual_window is null or char_length(usual_window) <= 120),   -- "June-July", "April-May (2026 closed 15 May)"
  add column if not exists field_of_study     text check (field_of_study is null or char_length(field_of_study) <= 200), -- as the sponsor puts it; `fields` stays STEM / All programmes
  add column if not exists open_to_futa       text check (open_to_futa is null or open_to_futa in ('Yes', 'No', 'Maybe')),
  add column if not exists checked_note       text check (checked_note is null or char_length(checked_note) <= 300),   -- who checked what, and when (executives only)
  add column if not exists watch_enabled      boolean not null default true,
  add column if not exists watch_url          text check (watch_url is null or (watch_url ~ '^https?://' and char_length(watch_url) <= 500)),  -- defaults to the official link
  add column if not exists last_checked_at    timestamptz,
  add column if not exists last_http_status   int,
  add column if not exists last_content_hash  text check (last_content_hash is null or char_length(last_content_hash) <= 64),
  add column if not exists last_signal        text check (last_signal is null or last_signal in ('open', 'closed', 'changed', 'unreachable', 'unknown')),
  add column if not exists last_signal_detail text check (last_signal_detail is null or char_length(last_signal_detail) <= 160),  -- our log only, never published
  add column if not exists next_check_at      timestamptz,
  add column if not exists fail_count         int not null default 0 check (fail_count >= 0),
  -- So the next check can ask "has it changed?" (If-None-Match / If-Modified-Since).
  add column if not exists last_etag          text check (last_etag is null or char_length(last_etag) <= 200),
  add column if not exists last_modified_header text check (last_modified_header is null or char_length(last_modified_header) <= 100);
create index if not exists opportunities_next_check_idx on public.opportunities (next_check_at nulls first) where watch_enabled;

-- ═════════════ 2. Every check the watcher makes ═════════════
create table if not exists public.opportunity_checks (
  id             bigint generated always as identity primary key,
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  checked_at     timestamptz not null default now(),
  http_status    int,
  signal         text not null check (signal in ('open', 'closed', 'changed', 'unreachable', 'unknown')),
  detail         text check (detail is null or char_length(detail) <= 160),
  deadline_found date   -- a future date seen next to "deadline", "closes"…: a suggestion, never copied over the deadline
);
create index if not exists opportunity_checks_opp_idx on public.opportunity_checks (opportunity_id, checked_at desc);

-- Executives read and add checks; nobody edits or removes them through the API. No public access.
alter table public.opportunity_checks enable row level security;
revoke all on table public.opportunity_checks from anon, public;
-- Created only if missing, so running the file again changes nothing (no DROP anywhere in this file).
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'opportunity_checks' and policyname = 'executives read checks') then
    create policy "executives read checks" on public.opportunity_checks for select to authenticated using (public.is_executive());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'opportunity_checks' and policyname = 'executives add checks') then
    create policy "executives add checks" on public.opportunity_checks for insert to authenticated with check (public.is_executive());
  end if;
end $$;
grant select, insert on table public.opportunity_checks to authenticated;
grant all on table public.opportunity_checks to service_role;

-- ═════════════ 3. The public page: "Last checked: 3 days ago" and the field of study ═════════════
-- The same view as 0014, with two columns added at the end. Still only approved, open opportunities.
grant select (last_checked_at, field_of_study) on public.opportunities to anon;
create or replace view public.public_opportunities with (security_invoker = true) as
  select id, type, title, sponsor, levels, fields, min_cgpa, amount, opens_on, deadline, rolling, official_url, summary, eligibility_notes, approved_at, updated_at,
         last_checked_at, field_of_study
  from public.opportunities
  where status = 'approved' and (deadline is null or deadline >= (now() at time zone 'Africa/Lagos')::date);
grant select on public.public_opportunities to anon, authenticated, service_role;
