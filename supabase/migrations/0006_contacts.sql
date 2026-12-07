-- JCCF FUTA website: private contact lists and birthdays. Run after 0005. Safe to run again.
--
-- The executives keep seven lists of people who aren't necessarily newsletter subscribers (presidents,
-- general secretaries, alumni, school officials…). Each person has a position on each list and, if they
-- shared it, a birthday (day and month only: a birth year is never stored).
--
-- Non-destructive: this file only creates new tables, indexes, policies and one trigger function for
-- its own table. It doesn't drop, truncate or change any existing table.
--
-- Access: RLS on every table. Only accounts in public.executives (signed in with Google) can read or
-- write, through public.is_executive(). The anon role gets no grants and no policies, so nothing here is
-- reachable from the public site. These rows never appear on public pages.

create extension if not exists citext;

-- ───────────── People ─────────────
create table if not exists public.contacts (
  id              uuid primary key default gen_random_uuid(),
  full_name       text not null check (char_length(btrim(full_name)) between 1 and 120),
  -- Unique when present. Postgres allows any number of NULLs in a unique column, so people without an
  -- email can be kept too.
  email           citext unique check (email is null or char_length(email) between 3 and 254),
  phone           text check (phone is null or char_length(phone) <= 40),
  fellowship      text check (fellowship is null or char_length(fellowship) <= 120),
  birthday_day    smallint check (birthday_day between 1 and 31),
  birthday_month  smallint check (birthday_month between 1 and 12),
  notes           text check (notes is null or char_length(notes) <= 2000),
  -- Set when they unsubscribe from any JCCF email (the token link, or Brevo). Never emailed again.
  unsubscribed_at timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- Both parts or neither.
  constraint contacts_birthday_both check ((birthday_day is null) = (birthday_month is null)),
  -- The day must exist in that month. 29 February is allowed (lib/contacts/birthdays.ts moves it to
  -- 28 February in years that aren't leap years).
  constraint contacts_birthday_valid check (
    birthday_day is null or birthday_day <= case birthday_month when 2 then 29 when 4 then 30 when 6 then 30 when 9 then 30 when 11 then 30 else 31 end
  )
);
-- Import matching without an email: same name (any case) and same phone.
create index if not exists contacts_name_phone_idx on public.contacts (lower(full_name), phone);
create index if not exists contacts_birthday_idx on public.contacts (birthday_month, birthday_day);

create or replace function public.contacts_touch() returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists contacts_touch on public.contacts;
create trigger contacts_touch before update on public.contacts for each row execute function public.contacts_touch();

-- ───────────── The seven lists ─────────────
create table if not exists public.contact_lists (
  id                   uuid primary key default gen_random_uuid(),
  slug                 text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name                 text not null check (char_length(name) between 1 and 80),
  description          text,
  sort_order           int not null default 0,
  -- Offered in the Position box before anyone has typed a position on this list.
  position_suggestions text[] not null default '{}',
  created_at           timestamptz not null default now()
);

insert into public.contact_lists (slug, name, description, sort_order, position_suggestions) values
  ('committee-of-presidents', 'Committee of Presidents', 'Presidents of the constituent fellowships (JCCFCOP).', 1, array['President']),
  ('committee-of-general-secretaries', 'Committee of General Secretaries', 'General secretaries of the constituent fellowships.', 2, array['General Secretary']),
  ('household-executives', 'Household Executives', 'Household Executive officers, current and past sessions.', 3, '{}'),
  ('jccf-unit-assistants', 'JCCF Unit Assistants', 'Assistants in the Household’s units.', 4, '{}'),
  ('alumni', 'Alumni', 'Past executives and members who have graduated.', 5, '{}'),
  ('fathers-of-the-land', 'Fathers of the Land', 'Fathers in the faith who stand with the Household.', 6, '{}'),
  ('school-officials', 'School Officials', 'University officers the Household writes to.', 7,
    array['Vice-Chancellor', 'DVC (Academic)', 'DVC (Development)', 'Registrar', 'Dean of Student Affairs', 'Chaplain'])
on conflict (slug) do nothing;

-- ───────────── Who is on which list, in what position ─────────────
-- One person can be on several lists, and on one list more than once (e.g. President in two sessions).
create table if not exists public.contact_list_members (
  id         uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.contacts (id) on delete cascade,
  list_id    uuid not null references public.contact_lists (id) on delete restrict,
  position   text check (position is null or char_length(position) between 1 and 80),
  session    text check (session is null or char_length(session) between 1 and 20),   -- e.g. 2025/2026
  is_current boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists contact_list_members_once_idx
  on public.contact_list_members (contact_id, list_id, (coalesce(position, '')), (coalesce(session, '')));
create index if not exists contact_list_members_list_idx on public.contact_list_members (list_id, is_current);

-- ───────────── Spreadsheet imports (a record of each one) ─────────────
create table if not exists public.import_batches (
  id                uuid primary key default gen_random_uuid(),
  uploaded_by       text,          -- the executive's sign-in email
  filename          text check (filename is null or char_length(filename) <= 200),
  row_count         int not null default 0 check (row_count >= 0),
  created_count     int not null default 0 check (created_count >= 0),
  updated_count     int not null default 0 check (updated_count >= 0),
  skipped_count     int not null default 0 check (skipped_count >= 0),
  -- "Everyone in this file knows JCCF FUTA will contact them by email." An import can't happen without it.
  consent_confirmed boolean not null check (consent_confirmed),
  created_at        timestamptz not null default now()
);
create index if not exists import_batches_created_idx on public.import_batches (created_at desc);

-- ───────────── RLS and grants: executives only, anon nothing ─────────────
do $$
declare t text;
begin
  foreach t in array array['contacts', 'contact_lists', 'contact_list_members', 'import_batches'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon', t);
    execute format('revoke all on table public.%I from public', t);
    execute format('drop policy if exists "executives only" on public.%I', t);
    execute format('create policy "executives only" on public.%I for all to authenticated using (public.is_executive()) with check (public.is_executive())', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end $$;

-- The seven lists are fixed: the backoffice can't add, rename or delete them (only this file does).
revoke insert, update, delete on table public.contact_lists from authenticated;
