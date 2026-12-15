-- JCCF FUTA website: a log of every run of the daily job (AUTOMATIONS.md). Run after 0012. Non-destructive
-- and safe to run again: it only adds one table and its policies.
--
-- Run it in the Supabase dashboard → SQL Editor → New query → paste this file → Run.
--
-- Why: the daily job used to write its problems only to Vercel's function log, so when it stopped early
-- (e.g. before migration 0012 was run) nothing in the backoffice said so. Each run now leaves a row here, and
-- /backoffice/automations shows the last one, with a red warning when the job hasn't run for over 26 hours.

create table if not exists public.dispatcher_runs (
  id            bigint generated always as identity primary key,
  -- daily: the 6 AM job (Vercel cron). plan: "Plan now" in the backoffice (plans, never sends).
  kind          text not null default 'daily' check (kind in ('daily', 'plan')),
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  planned_count int not null default 0 check (planned_count >= 0),   -- emails in the 30-day plan after the run
  sent_count    int not null default 0 check (sent_count >= 0),      -- automatic emails sent to people
  dropped_count int not null default 0 check (dropped_count >= 0),   -- people who didn't get one (limit)
  error         text check (error is null or char_length(error) <= 2000),
  -- Counts only (test copies, newsletters, clean-up, scholarship checks): never addresses or names.
  details       jsonb not null default '{}'::jsonb,
  started_by    text   -- the executive who pressed "Plan now"; empty for the daily job
);
create index if not exists dispatcher_runs_started_idx on public.dispatcher_runs (started_at desc);

-- Executives read it; only the server (service_role) writes it. anon gets nothing.
alter table public.dispatcher_runs enable row level security;
revoke all on table public.dispatcher_runs from anon, public;
drop policy if exists "executives read" on public.dispatcher_runs;
create policy "executives read" on public.dispatcher_runs for select to authenticated using (public.is_executive());
grant select on table public.dispatcher_runs to authenticated;
grant all on table public.dispatcher_runs to service_role;
