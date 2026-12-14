-- JCCF FUTA website: automatic emails (AUTOMATIONS.md). Run after 0011. Non-destructive and safe to run
-- again: it only adds columns, tables, constraints and functions. No table is dropped or rewritten.
--
-- Run it in the Supabase dashboard → SQL Editor → New query → paste this file → Run.
--
-- Contents: 1. first names and greetings · 2. alert sending (Resend usage, the alert log) · 3. what each
-- person wants · 4. settings (test mode starts ON) · 5. the plan of automatic emails · 6. announcements.
-- Run it BEFORE deploying the code that uses it: the site reads first_name and greeting_name.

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

-- ═════════════ 3. What each person wants (the "Manage your emails" page) ═════════════
-- reminder_pref: all (every reminder), fewer (a week before, the day itself and the recap), none.
-- greetings_opt_in: new-month, new-year and holiday greetings. On for newsletter subscribers; for people
--   who are only on a contact list it stays off until they (or an executive) turn it on.
-- birthday_email: a birthday email on their birthday (contacts only: subscribers have no birthday).
-- Unsubscribing (status / unsubscribed_at) still stops everything, whatever these say.
alter table public.newsletter_subscribers
  add column if not exists reminder_pref    text not null default 'all',
  add column if not exists greetings_opt_in boolean not null default true;
alter table public.contacts
  add column if not exists reminder_pref    text not null default 'all',
  add column if not exists greetings_opt_in boolean not null default false,
  add column if not exists birthday_email   boolean not null default true;
do $$ begin
  alter table public.newsletter_subscribers add constraint newsletter_subscribers_reminder_pref_check check (reminder_pref in ('all', 'fewer', 'none'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.contacts add constraint contacts_reminder_pref_check check (reminder_pref in ('all', 'fewer', 'none'));
exception when duplicate_object then null; end $$;

-- The "Manage your emails" page (/unsubscribe?t=…): the contact with this address, and saving their
-- choices on it. By rpc, so the address travels in the request body. Server only.
create or replace function public.contact_prefs_by_email(p_email text)
returns table (id uuid, greeting_name text, reminder_pref text, greetings_opt_in boolean, birthday_email boolean, has_birthday boolean)
language sql stable security invoker set search_path = public as $$
  select c.id, c.greeting_name, c.reminder_pref, c.greetings_opt_in, c.birthday_email, c.birthday_day is not null
  from public.contacts c where c.email = p_email::citext and c.deleted_at is null limit 1;
$$;
create or replace function public.contact_set_prefs(p_email text, p_reminder_pref text, p_greetings boolean, p_birthday boolean, p_first_name text)
returns void language sql security invoker set search_path = public as $$
  update public.contacts set
    reminder_pref = p_reminder_pref,
    greetings_opt_in = p_greetings,
    birthday_email = coalesce(p_birthday, birthday_email),
    -- Their own first name wins over one an executive typed; a blank one is left as it was.
    greeting_name = case when greeting_name is not null and p_first_name is not null then p_first_name else greeting_name end
  where email = p_email::citext and deleted_at is null;
$$;
revoke all on function public.contact_prefs_by_email(text) from public, anon, authenticated;
revoke all on function public.contact_set_prefs(text, text, boolean, boolean, text) from public, anon, authenticated;
grant execute on function public.contact_prefs_by_email(text) to service_role;
grant execute on function public.contact_set_prefs(text, text, boolean, boolean, text) to service_role;

-- ═════════════ 4. Settings (one row) ═════════════
-- test_mode starts ON: until an executive turns it off, every automatic email goes only to the
-- executives, marked [TEST], saying how many people would have got it.
create table if not exists public.automation_settings (
  id                 boolean primary key default true check (id),
  paused_all         boolean not null default false,
  test_mode          boolean not null default true,
  reminders_on       boolean not null default true,
  recaps_on          boolean not null default true,
  birthdays_on       boolean not null default true,
  birthday_digest_on boolean not null default true,
  new_month_on       boolean not null default true,
  new_year_on        boolean not null default true,
  holidays_on        boolean not null default true,
  gs_weekly_on       boolean not null default true,
  gs_weekly_note     text not null default '' check (char_length(gs_weekly_note) <= 1000),
  new_month_message  text not null default '' check (char_length(new_month_message) <= 2000),
  run_started_at     timestamptz,   -- the daily job's lock: a second run while one is going does nothing
  updated_by         text,
  updated_at         timestamptz not null default now()
);
insert into public.automation_settings (id) values (true) on conflict (id) do nothing;

-- ═════════════ 5. The plan: every automatic email, one row per message per day ═════════════
-- kind + ref + offset_days + due_date is unique, so planning the same day twice changes nothing.
-- ref: the programme's id (reminder, recap), the contact's id (birthday), 'YYYY-MM' (new_month),
-- 'YYYY' (new_year), the holiday's key (holiday), the Saturday's date (gs_weekly), the campaign id (custom).
create table if not exists public.scheduled_messages (
  id               bigint generated always as identity primary key,
  kind             text not null check (kind in ('reminder', 'recap', 'birthday', 'birthday_admin_digest', 'new_month', 'new_year', 'holiday', 'gs_weekly', 'custom')),
  ref              text not null default '',
  offset_days      int  not null default 0,
  due_date         date not null,
  send_at          timestamptz not null,
  status           text not null default 'planned' check (status in ('planned', 'ready', 'sent', 'skipped', 'dropped', 'failed')),
  priority         smallint not null default 5 check (priority between 1 and 9),
  title            text check (title is null or char_length(title) <= 200),   -- what it is about, for the list
  subject_override text check (subject_override is null or char_length(subject_override) between 1 and 150),
  body_override    text check (body_override is null or char_length(body_override) <= 4000),
  audience_size    int,
  sent_count       int not null default 0 check (sent_count >= 0),
  dropped_count    int not null default 0 check (dropped_count >= 0),
  test             boolean not null default false,   -- sent in test mode (executives only)
  error            text check (error is null or char_length(error) <= 500),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  sent_at          timestamptz,
  unique (kind, ref, offset_days, due_date)
);
create index if not exists scheduled_messages_due_idx on public.scheduled_messages (due_date, status);

-- Who has been sent which message: makes the daily job safe to run twice, and lets greetings that didn't
-- fit today go tomorrow to the people who haven't had them. The person is claimed BEFORE the email goes,
-- so a second run never sends it again.
create table if not exists public.scheduled_deliveries (
  message_id  bigint not null references public.scheduled_messages (id) on delete cascade,
  email       citext not null,
  campaign_id uuid references public.campaigns (id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (message_id, email)
);

-- Automatic emails are recorded as campaigns too (template 'automatic'), so Brevo's delivered / opened /
-- clicked events land on them like on any newsletter. They don't show in the Newsletters list.
alter table public.campaigns drop constraint if exists campaigns_template_check;
alter table public.campaigns add constraint campaigns_template_check check (template in ('newsletter', 'letter', 'announcement', 'automatic'));

-- ═════════════ 6. Announcements (the Saturday email to General Secretaries) ═════════════
create table if not exists public.announcements (
  id                  uuid primary key default gen_random_uuid(),
  title               text not null check (char_length(btrim(title)) between 1 and 120),
  body                text not null default '' check (char_length(body) <= 1000),
  starts_on           date not null,
  ends_on             date not null,
  include_in_gs_email boolean not null default true,
  created_by          text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint announcements_dates_check check (ends_on >= starts_on)
);

-- ═════════════ RLS and grants: executives only, anon nothing ═════════════
-- The daily job and the alerts use the server's secret key (service_role). Signed-in executives read and
-- change settings through RLS (public.is_executive()). anon gets no grants at all.
do $$
declare t text;
begin
  foreach t in array array['resend_usage', 'notification_log', 'automation_settings', 'scheduled_messages', 'scheduled_deliveries', 'announcements'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, public', t);
    execute format('drop policy if exists "executives only" on public.%I', t);
    execute format('create policy "executives only" on public.%I for all to authenticated using (public.is_executive()) with check (public.is_executive())', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end $$;
grant usage on all sequences in schema public to authenticated, service_role;
