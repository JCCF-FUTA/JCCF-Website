-- JCCF FUTA website: testimonies (/testimonies, /backoffice/testimonies). Run after 0015.
-- Non-destructive and safe to run again: it adds one table, one view, one column, policies and grants.
-- Nothing is dropped, deleted or retyped.
--
-- Run it in the Supabase dashboard → SQL Editor → New query → paste this file → Run.

-- ═════════════ 1. Testimonies ═════════════
-- Programmes live in Sanity, so programme_id holds the programme's web address (slug) and programme_title
-- its name when the testimony was sent (shown even if the programme is later renamed).
-- contact is private: never public, only the executives see it (to follow up).
-- Nothing is deleted from the backoffice: "Move to Recently deleted" sets deleted_at, and the daily job
-- removes it for good 30 days later, like contacts.
create table if not exists public.testimonies (
  id              uuid primary key default gen_random_uuid(),
  name            text check (name is null or char_length(btrim(name)) between 1 and 100),
  is_anonymous    boolean not null default false,
  programme_id    text check (programme_id is null or char_length(programme_id) <= 120),
  programme_title text check (programme_title is null or char_length(programme_title) <= 200),
  programme_other text check (programme_other is null or char_length(programme_other) <= 120),
  body            text not null check (char_length(btrim(body)) between 30 and 2000),
  contact         text not null check (char_length(btrim(contact)) between 3 and 200),
  consent         boolean not null check (consent),
  status          text not null default 'pending' check (status in ('pending', 'approved', 'hidden')),
  approved_by     text,
  approved_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  deleted_by      text,
  -- A name unless they asked to stay anonymous (then no name is kept at all).
  constraint testimonies_name_or_anonymous check (is_anonymous or name is not null)
);
create index if not exists testimonies_status_idx on public.testimonies (status, created_at desc);

-- ═════════════ 2. Who may do what ═════════════
-- The public form saves through the server (service_role), after Turnstile and the rate limit: anon can't
-- insert directly. Every executive can read, edit, approve, hide and move to Recently deleted. The
-- public reads approved ones through public_testimonies, which has no contact column.
alter table public.testimonies enable row level security;
revoke all on table public.testimonies from anon, public;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'testimonies' and policyname = 'executives only') then
    create policy "executives only" on public.testimonies for all to authenticated using (public.is_executive()) with check (public.is_executive());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'testimonies' and policyname = 'public reads approved') then
    create policy "public reads approved" on public.testimonies for select to anon using (status = 'approved' and deleted_at is null);
  end if;
end $$;
grant select, insert, update on table public.testimonies to authenticated;
grant all on table public.testimonies to service_role;
-- The public may read these columns of approved testimonies, and never contact.
grant select (id, name, is_anonymous, programme_id, programme_title, programme_other, body, status, deleted_at, approved_at) on public.testimonies to anon;

create or replace view public.public_testimonies with (security_invoker = true) as
  select id,
         case when is_anonymous then 'A JCCF member' else name end as display_name,
         programme_id, programme_title, programme_other, body, approved_at
  from public.testimonies
  where status = 'approved' and deleted_at is null;
revoke all on public.public_testimonies from public;
grant select on public.public_testimonies to anon, authenticated, service_role;

-- ═════════════ 3. The change history covers more than contacts now ═════════════
-- area: null for contact lists (as before), 'testimonies', 'content' (Settings), 'programmes'.
alter table public.audit_log add column if not exists area text check (area is null or char_length(area) <= 40);
create index if not exists audit_log_area_idx on public.audit_log (area, created_at desc);
