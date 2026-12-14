-- JCCF FUTA website: automatic emails (AUTOMATIONS.md). Run after 0011. Non-destructive and safe to run
-- again: it only adds columns, tables, constraints and functions. No table is dropped or rewritten.
--
-- Run it in the Supabase dashboard → SQL Editor → New query → paste this file → Run.

-- ═════════════ 1. First names and greetings ═════════════
-- How emails greet people (lib/newsletter/greeting.ts): the first name they typed when subscribing, or the
-- "name to greet them by" an executive set on a contact; else title + surname; else "friend". A first name
-- is never guessed from a full name.

alter table public.newsletter_subscribers
  add column if not exists first_name text;
alter table public.contacts
  add column if not exists greeting_name text;
-- contacts.title already exists (migration 0009).

do $$ begin
  alter table public.newsletter_subscribers add constraint newsletter_subscribers_first_name_check
    check (first_name is null or char_length(first_name) between 1 and 40);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.contacts add constraint contacts_greeting_name_check
    check (greeting_name is null or char_length(greeting_name) between 1 and 40);
exception when duplicate_object then null; end $$;

-- What to greet each address by: every subscriber row and live contact with that address (any case).
-- By rpc, so addresses travel in the POST body, not a URL (see 0007). Server only.
create or replace function public.greeting_people(p_emails text[])
returns table (email text, first_name text, greeting_name text, title text, full_name text)
language sql stable security invoker set search_path = public as $$
  select s.email::text, s.first_name, null::text, null::text, s.name
  from public.newsletter_subscribers s where s.email = any (p_emails::citext[])
  union all
  select c.email::text, null::text, c.greeting_name, c.title, c.full_name
  from public.contacts c where c.email = any (p_emails::citext[]) and c.deleted_at is null;
$$;
revoke all on function public.greeting_people(text[]) from public, anon, authenticated;
grant execute on function public.greeting_people(text[]) to service_role;

-- Signing up again with a first name: keep the one we have, or fill it in if there isn't one yet (someone
-- else typing your address can't rename you). Server only.
create or replace function public.newsletter_set_first_name(p_email text, p_first_name text)
returns void language sql security invoker set search_path = public as $$
  update public.newsletter_subscribers set first_name = p_first_name
  where email = p_email::citext and first_name is null and p_first_name is not null;
$$;
revoke all on function public.newsletter_set_first_name(text, text) from public, anon, authenticated;
grant execute on function public.newsletter_set_first_name(text, text) to service_role;

-- ═════════════ 2. Alerts: Resend first, Brevo as backup ═════════════
-- lib/notify.ts sends every alert and thank-you note. It counts what Resend sent per UTC day (Resend's free
-- plan: 100 a day, 3,000 a month) and stops using Resend once a limit is reached, or when Resend says so
-- (day_full / month_full), switching to Brevo.
create table if not exists public.resend_usage (
  day        date primary key,
  sent       int not null default 0 check (sent >= 0),
  day_full   boolean not null default false,
  month_full boolean not null default false
);

-- One row per alert or automatic email sent: what kind, which service, whether it went. Never the
-- address, subject or text.
create table if not exists public.notification_log (
  id         bigint generated always as identity primary key,
  kind       text not null check (char_length(kind) between 1 and 60),
  provider   text check (provider in ('resend', 'brevo')),
  status     text not null check (status in ('sent', 'failed')),
  created_at timestamptz not null default now()
);
create index if not exists notification_log_created_idx on public.notification_log (created_at desc);

-- Count n emails sent through Resend today (UTC), or mark today's/this month's limit as reached.
create or replace function public.resend_usage_add(p_n int, p_day_full boolean default false, p_month_full boolean default false)
returns void language sql security invoker set search_path = public as $$
  insert into public.resend_usage as u (day, sent, day_full, month_full)
  values ((now() at time zone 'UTC')::date, greatest(p_n, 0), p_day_full, p_month_full)
  on conflict (day) do update set
    sent = u.sent + greatest(p_n, 0),
    day_full = u.day_full or p_day_full,
    month_full = u.month_full or p_month_full;
$$;
revoke all on function public.resend_usage_add(int, boolean, boolean) from public, anon, authenticated;
grant execute on function public.resend_usage_add(int, boolean, boolean) to service_role;

-- Give back n from today's newsletter allowance (a Brevo backup alert that Brevo then refused).
create or replace function public.newsletter_release_budget(p_n int)
returns void language sql security invoker set search_path = public as $$
  update public.send_budget set sent = greatest(0, sent - greatest(p_n, 0))
  where day = (now() at time zone 'Africa/Lagos')::date;
$$;
revoke all on function public.newsletter_release_budget(int) from public, anon, authenticated;
grant execute on function public.newsletter_release_budget(int) to service_role;

-- ═════════════ RLS and grants: executives only, anon nothing ═════════════
-- The daily job and the alerts use the server's secret key (service_role). Signed-in executives read and
-- change settings through RLS (public.is_executive()). anon gets no grants at all.
do $$
declare t text;
begin
  foreach t in array array['resend_usage', 'notification_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, public', t);
    execute format('drop policy if exists "executives only" on public.%I', t);
    execute format('create policy "executives only" on public.%I for all to authenticated using (public.is_executive()) with check (public.is_executive())', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end $$;
grant usage on all sequences in schema public to authenticated, service_role;
