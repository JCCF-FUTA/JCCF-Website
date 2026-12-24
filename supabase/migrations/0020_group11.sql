-- Group 11 additions. Review in Supabase, then run with RLS enabled.
-- Non-destructive: adds columns, tables, indexes, policies, and functions only.
-- Before running, replace the placeholder email below with Kayode's executive account email.

alter table public.executives add column if not exists is_super_admin boolean not null default false;

-- The only personal account value in this migration belongs in this one-off update.
update public.executives set is_super_admin = true, is_admin = true
where email = 'PASTE_KAYODE_EXECUTIVE_EMAIL_HERE'::citext;
do $$ begin
  if not exists (select 1 from public.executives where is_super_admin) then
    raise notice 'Replace the placeholder in the one-off update with Kayode’s executive email before production use.';
  end if;
end $$;
create unique index if not exists executives_one_super_admin_idx on public.executives (is_super_admin) where is_super_admin;

create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1 from auth.identities i
    join public.executives e on e.email = (i.identity_data ->> 'email')::citext
    where i.user_id = auth.uid() and i.provider = 'google'
      and e.removed_at is null and e.is_super_admin
  );
$$;
revoke all on function public.is_super_admin() from public;
grant execute on function public.is_super_admin() to authenticated;

create or replace function public.executives_protect_super_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.is_super_admin then raise exception 'The super admin account cannot be deleted.' using errcode = 'check_violation'; end if;
    return old;
  end if;
  if old.is_super_admin and (not new.is_super_admin or not new.is_admin or new.removed_at is not null) then
    raise exception 'The super admin account cannot be demoted or removed.' using errcode = 'check_violation';
  end if;
  if new.is_super_admin and not old.is_super_admin and not public.is_super_admin() then
    raise exception 'Only the super admin can grant super admin status.' using errcode = 'check_violation';
  end if;
  if new.is_admin is distinct from old.is_admin and not public.is_super_admin() then
    raise exception 'Only the super admin can change admin access.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists executives_protect_super_admin on public.executives;
create trigger executives_protect_super_admin before update or delete on public.executives
for each row execute function public.executives_protect_super_admin();
drop policy if exists "admins change access" on public.executives;
create policy "super admins change access" on public.executives
for update to authenticated using (public.is_super_admin()) with check (public.is_super_admin());
grant insert on public.executives to authenticated;
drop policy if exists "super admins add executives" on public.executives;
create policy "super admins add executives" on public.executives for insert to authenticated with check (public.is_super_admin() and not is_super_admin);

-- Current birthday details stay in the private contact database. Keep old day/month columns for compatibility.
alter table public.contacts add column if not exists date_of_birth date;
create index if not exists contacts_date_of_birth_idx on public.contacts (date_of_birth) where date_of_birth is not null;

-- New cohort status and audit timestamp for watched opportunities.
alter table public.opportunities add column if not exists cohort_detected_at timestamptz;
alter table public.opportunities drop constraint if exists opportunities_status_check;
alter table public.opportunities add constraint opportunities_status_check
  check (status in ('suggested', 'approved', 'rejected', 'expired', 'watching_next_cohort'));
update public.opportunities set status = 'watching_next_cohort', watch_enabled = true, updated_at = now()
where status = 'expired';

-- Editable automatic email templates and immutable version snapshots.
create table if not exists public.email_templates (
  key text primary key,
  name text not null,
  subject text not null default '',
  body jsonb not null default '{}'::jsonb,
  variables text[] not null default '{}',
  version integer not null default 1 check (version > 0),
  updated_by text,
  updated_at timestamptz not null default now(),
  active boolean not null default true
);
create table if not exists public.email_template_versions (
  id bigint generated always as identity primary key,
  template_key text not null references public.email_templates(key),
  version integer not null check (version > 0),
  subject text not null,
  body jsonb not null,
  variables text[] not null default '{}',
  updated_by text,
  created_at timestamptz not null default now(),
  unique (template_key, version)
);
create table if not exists public.holiday_sends (
  id bigint generated always as identity primary key,
  send_key text not null,
  recipient_hash text not null,
  status text not null check (status in ('sent', 'failed', 'skipped')),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (send_key, recipient_hash)
);
create table if not exists public.user_view_settings (
  executive_id uuid not null references public.executives(id),
  view_key text not null,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (executive_id, view_key)
);

create or replace function public.email_template_variables_allowed() returns trigger
language plpgsql set search_path = public as $$
declare allowed text[];
begin
  allowed := case new.key
    when 'opportunities_digest' then array['count_changed','list_items','review_link']
    when 'exec_alert_prayer' then array['sender_name','review_link']
    when 'exec_alert_counselling' then array['sender_name','review_link']
    when 'exec_alert_report' then array['sender_name','review_link']
    when 'subscriber_confirm' then array['first_name','unsubscribe_link']
    when 'contact_reply' then array['first_name']
    when 'testimony_received' then array['first_name']
    when 'testimony_approved' then array['first_name','programme']
    when 'holiday_christmas' then array['first_name']
    when 'holiday_boxingday' then array['first_name']
    when 'holiday_newyear' then array['first_name','year']
    when 'birthday_greeting' then array['first_name']
    when 'home_birthday_banner' then array['first_name','date_without_year']
    else null
  end;
  if allowed is null then raise exception 'Unknown email template key.' using errcode = 'check_violation'; end if;
  if not (new.variables <@ allowed) then raise exception 'This email template contains a variable that is not allowed for its key.' using errcode = 'check_violation'; end if;
  return new;
end $$;
drop trigger if exists email_templates_validate_variables on public.email_templates;
create trigger email_templates_validate_variables before insert or update of key, variables on public.email_templates
for each row execute function public.email_template_variables_allowed();

alter table public.email_templates enable row level security;
alter table public.email_template_versions enable row level security;
alter table public.holiday_sends enable row level security;
alter table public.user_view_settings enable row level security;
drop policy if exists "executives manage email templates" on public.email_templates;
create policy "executives manage email templates" on public.email_templates for all to authenticated
using (public.is_executive()) with check (public.is_executive());
drop policy if exists "executives manage email template versions" on public.email_template_versions;
drop policy if exists "executives read email template versions" on public.email_template_versions;
drop policy if exists "executives add email template versions" on public.email_template_versions;
create policy "executives read email template versions" on public.email_template_versions for select to authenticated using (public.is_executive());
create policy "executives add email template versions" on public.email_template_versions for insert to authenticated with check (public.is_executive());
drop policy if exists "executives read holiday counts" on public.holiday_sends;
create policy "executives read holiday counts" on public.holiday_sends for select to authenticated using (public.is_executive());
drop policy if exists "executives manage own views" on public.user_view_settings;
create policy "executives manage own views" on public.user_view_settings for all to authenticated
using (public.is_executive() and executive_id in (
  select e.id from public.executives e join auth.identities i on e.email = (i.identity_data ->> 'email')::citext where i.user_id = auth.uid()
)) with check (public.is_executive() and executive_id in (
  select e.id from public.executives e join auth.identities i on e.email = (i.identity_data ->> 'email')::citext where i.user_id = auth.uid()
));

grant select, insert, update, delete on public.email_templates, public.user_view_settings to authenticated;
grant select, insert on public.email_template_versions to authenticated;
grant select on public.holiday_sends to authenticated;
grant usage, select on sequence public.email_template_versions_id_seq, public.holiday_sends_id_seq to authenticated;
grant all on public.email_templates, public.email_template_versions, public.holiday_sends to service_role;
grant all on public.user_view_settings to service_role;

-- Allowed template variables are checked in application code on every save; RLS keeps edits executive-only.
