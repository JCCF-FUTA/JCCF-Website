-- JCCF FUTA website, Group 9: soft delete everywhere in the back office, admins, and the new-generation
-- checklist. Run after 0018 in the Supabase SQL editor (staging first, then live).
--
-- Non-destructive and safe to run again: only adds columns, tables, indexes, functions, triggers and
-- policies. No row is deleted, no column or table is dropped, and RLS stays on everywhere.
--
-- After running it, mark the admins by hand (the emails are never written in the code):
--   insert into public.executives (email, is_admin)
--   values ('admin email 1', true), ('admin email 2', true), ('admin email 3', true)
--   on conflict (email) do update set is_admin = true, removed_at = null, removed_by = null;

-- ───────────── 1. Soft delete: "Delete" keeps the row, and Recently deleted can restore it ─────────────
-- Messages (campaigns): only drafts and tested drafts can be deleted.
alter table public.campaigns add column if not exists deleted_at timestamptz;
alter table public.campaigns add column if not exists deleted_by text check (deleted_by is null or char_length(deleted_by) <= 254);
create index if not exists campaigns_deleted_idx on public.campaigns (deleted_at) where deleted_at is not null;

-- Subscribers: a deleted subscriber keeps their row, so an unsubscribed, bounced or spam address stays
-- suppressed. Deleting takes them off the newsletter (on_newsletter = false); restoring puts back what it was.
alter table public.newsletter_subscribers add column if not exists deleted_at timestamptz;
alter table public.newsletter_subscribers add column if not exists deleted_by text check (deleted_by is null or char_length(deleted_by) <= 254);
alter table public.newsletter_subscribers add column if not exists on_newsletter_before_delete boolean;
create index if not exists newsletter_subscribers_deleted_idx on public.newsletter_subscribers (deleted_at) where deleted_at is not null;

-- Opportunities, their sources and the watchlist, announcements and email lists.
alter table public.opportunities add column if not exists deleted_at timestamptz;
alter table public.opportunities add column if not exists deleted_by text check (deleted_by is null or char_length(deleted_by) <= 254);
alter table public.scholarship_sources add column if not exists deleted_at timestamptz;
alter table public.scholarship_sources add column if not exists deleted_by text check (deleted_by is null or char_length(deleted_by) <= 254);
alter table public.scholarship_watchlist add column if not exists deleted_at timestamptz;
alter table public.scholarship_watchlist add column if not exists deleted_by text check (deleted_by is null or char_length(deleted_by) <= 254);
alter table public.announcements add column if not exists deleted_at timestamptz;
alter table public.announcements add column if not exists deleted_by text check (deleted_by is null or char_length(deleted_by) <= 254);
alter table public.audiences add column if not exists deleted_at timestamptz;
alter table public.audiences add column if not exists deleted_by text check (deleted_by is null or char_length(deleted_by) <= 254);

-- The public opportunities view never shows a deleted one. (Same columns as 0018; the view runs as the
-- caller, so the website's key needs to read deleted_at too.)
grant select (deleted_at) on public.opportunities to anon;
create or replace view public.public_opportunities with (security_invoker = true) as
  select id, type, title, sponsor, levels, fields, min_cgpa, amount, opens_on, deadline, rolling, official_url, summary, eligibility_notes, approved_at, updated_at,
         last_checked_at, field_of_study, documents_required, how_to_apply, key_requirements
  from public.opportunities
  where status = 'approved' and deleted_at is null and (deadline is null or deadline >= (now() at time zone 'Africa/Lagos')::date);
grant select on public.public_opportunities to anon, authenticated, service_role;

grant select (deleted_at) on public.scholarship_watchlist to anon;
create or replace view public.public_scholarship_watchlist with (security_invoker = true) as
  select id, name, fields, levels, min_cgpa, usual_opening, opening_months, amount, other_requirements, official_url, updated_at
  from public.scholarship_watchlist
  where deleted_at is null;
grant select on public.public_scholarship_watchlist to anon, authenticated, service_role;

-- Signing up again on the website brings a deleted subscriber back (they asked for the newsletter).
create or replace function public.newsletter_rejoin(p_email text)
returns boolean
language sql volatile security invoker set search_path = public as $$
  with joined as (
    update public.newsletter_subscribers
    set status = 'active', on_newsletter = true, unsubscribed_at = null, consent_at = now(),
        deleted_at = null, deleted_by = null, on_newsletter_before_delete = null
    where email = p_email::citext
      and (status = 'unsubscribed' or (status = 'active' and (on_newsletter = false or deleted_at is not null)))
    returning 1
  )
  select exists (select 1 from joined);
$$;
revoke all on function public.newsletter_rejoin(text) from public, anon, authenticated;
grant execute on function public.newsletter_rejoin(text) to service_role;

-- ───────────── 2. Admins, and removing back office access ─────────────
-- public.executives stays the only source of truth. New columns:
--   id          a stable id (the checklist records who did each step)
--   is_admin    may open Settings → System and Advanced, and add or remove access
--   removed_at  access removed (kept for the record; restoring clears it)
alter table public.executives add column if not exists id uuid not null default gen_random_uuid();
create unique index if not exists executives_id_idx on public.executives (id);
alter table public.executives add column if not exists is_admin boolean not null default false;
alter table public.executives add column if not exists removed_at timestamptz;
alter table public.executives add column if not exists removed_by text check (removed_by is null or char_length(removed_by) <= 254);
alter table public.executives add column if not exists name text check (name is null or char_length(name) <= 120);

-- A removed executive can no longer use the back office.
create or replace function public.is_executive()
returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1
    from auth.identities i
    join public.executives e on e.email = (i.identity_data ->> 'email')::citext
    where i.user_id = auth.uid() and i.provider = 'google' and e.removed_at is null
  );
$$;
revoke all on function public.is_executive() from public;
grant execute on function public.is_executive() to authenticated;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1
    from auth.identities i
    join public.executives e on e.email = (i.identity_data ->> 'email')::citext
    where i.user_id = auth.uid() and i.provider = 'google' and e.removed_at is null and e.is_admin
  );
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- Executives can see who has access (the checklist's access list). Only admins can change a row, and
-- nobody can add or delete rows through the API: new access is still added in the SQL editor.
grant select, update on table public.executives to authenticated;
drop policy if exists "executives see the access list" on public.executives;
create policy "executives see the access list" on public.executives
  for select to authenticated using (public.is_executive());
drop policy if exists "admins change access" on public.executives;
create policy "admins change access" on public.executives
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Never leave the back office without an admin, and nobody removes their own access by mistake.
create or replace function public.executives_keep_an_admin() returns trigger
language plpgsql security definer set search_path = public, auth as $$
declare me citext;
begin
  if new.email is distinct from old.email then
    raise exception 'An email can’t be changed. Add the new address instead.' using errcode = 'check_violation';
  end if;
  select (i.identity_data ->> 'email')::citext into me from auth.identities i where i.user_id = auth.uid() and i.provider = 'google' limit 1;
  if me is not null and old.email = me and new.removed_at is not null and old.removed_at is null then
    raise exception 'You can’t remove your own access.' using errcode = 'check_violation';
  end if;
  if (old.is_admin and old.removed_at is null) and (not new.is_admin or new.removed_at is not null)
     and not exists (select 1 from public.executives e where e.email <> old.email and e.is_admin and e.removed_at is null) then
    raise exception 'There must always be at least one admin.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists executives_keep_an_admin on public.executives;
create trigger executives_keep_an_admin before update on public.executives for each row execute function public.executives_keep_an_admin();

-- ───────────── 3. The new-generation checklist (Settings → New generation) ─────────────
-- One row each time a step is marked done for a session. Undo (admins only) keeps the row and sets
-- undone_at, so the History shows both.
create table if not exists public.generation_handover_steps (
  id           uuid primary key default gen_random_uuid(),
  session_id   uuid not null references public.sessions (id),
  step_key     text not null check (step_key in ('session-name', 'start-session', 'household-executives', 'committees',
                                                 'automatic-emails', 'give-page', 'programmes', 'remove-access')),
  done_at      timestamptz not null default now(),
  done_by      uuid references public.executives (id),
  done_by_name text check (done_by_name is null or char_length(done_by_name) <= 254),
  note         text check (note is null or char_length(note) <= 500),
  undone_at    timestamptz,
  undone_by    text check (undone_by is null or char_length(undone_by) <= 254)
);
-- At most one live (not undone) row per step and session.
create unique index if not exists generation_handover_steps_once_idx on public.generation_handover_steps (session_id, step_key) where undone_at is null;
create index if not exists generation_handover_steps_session_idx on public.generation_handover_steps (session_id, done_at desc);

alter table public.generation_handover_steps enable row level security;
revoke all on table public.generation_handover_steps from public, anon;
grant select, insert, update on table public.generation_handover_steps to authenticated;
grant all on table public.generation_handover_steps to service_role;
drop policy if exists "executives read the checklist" on public.generation_handover_steps;
create policy "executives read the checklist" on public.generation_handover_steps
  for select to authenticated using (public.is_executive());
drop policy if exists "executives tick steps" on public.generation_handover_steps;
create policy "executives tick steps" on public.generation_handover_steps
  for insert to authenticated with check (public.is_executive() and undone_at is null);
-- Executives may update a step (its note); only an admin may undo one.
drop policy if exists "executives update steps; admins undo" on public.generation_handover_steps;
create policy "executives update steps; admins undo" on public.generation_handover_steps
  for update to authenticated using (public.is_executive()) with check (public.is_executive() and (undone_at is null or public.is_admin()));

-- ───────────── 4. History: the checklist, access and live-banner entries ─────────────
-- audit_log.area (0016) gets these values: 'handover', 'access', 'live'. No change needed to the table.

notify pgrst, 'reload schema';
