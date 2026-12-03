-- JCCF FUTA website — Supabase schema (PRD F5–F8, Roles and permissions)
-- Run in Supabase → SQL editor, or with the Supabase CLI: supabase db push
--
-- Model: public forms never talk to Supabase directly. The Next.js API routes verify Turnstile and
-- insert with the server's secret key. Executives signed in with Google read through RLS policies below.
-- Row-level security is ON for every table; anonymous users have no access at all.

create extension if not exists citext;

-- ───────────── Who can open /backoffice ─────────────
-- public.executives is the ONLY list of people who can use the backoffice. One row per Google account
-- email. There are no roles: everyone on the list sees everything. Add or remove rows in the SQL editor
-- (supabase/snippets/add_executive.sql); the emails are never written in the code.
--
-- A row only counts when the person signed in WITH GOOGLE using that email. Anyone can create a Supabase
-- account through the public API, so matching on email alone would not be safe.
create table if not exists public.executives (
  email      citext primary key,
  label      text,                -- e.g. "Shared Household account"
  created_at timestamptz not null default now()
);
-- RLS on and no policies: the list can't be read or changed through the API, only in the SQL editor
-- (and by the server's secret key, which emails new-message alerts to these addresses).
alter table public.executives enable row level security;

create or replace function public.is_executive()
returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1
    from auth.identities i
    join public.executives e on e.email = (i.identity_data ->> 'email')::citext
    where i.user_id = auth.uid() and i.provider = 'google'
  );
$$;
revoke all on function public.is_executive() from public;
grant execute on function public.is_executive() to authenticated;

-- ───────────── Newsletter (F7) ─────────────
create table if not exists public.newsletter_subscribers (
  id         bigint generated always as identity primary key,
  email      citext not null unique,
  source     text,
  created_at timestamptz not null default now()
);
alter table public.newsletter_subscribers enable row level security;
create policy "executives read subscribers" on public.newsletter_subscribers
  for select to authenticated using (public.is_executive());
create policy "executives remove subscribers" on public.newsletter_subscribers
  for delete to authenticated using (public.is_executive());

-- ───────────── Prayer requests (F6): executives only; the text is never emailed ─────────────
create table if not exists public.prayer_requests (
  id          bigint generated always as identity primary key,
  name        text,
  contact     text,
  request     text not null check (char_length(request) between 1 and 2000),
  may_contact boolean not null default false,
  prayed_for  boolean not null default false,
  prayed_at   timestamptz,
  created_at  timestamptz not null default now()
);
alter table public.prayer_requests enable row level security;
create policy "executives read prayer requests" on public.prayer_requests
  for select to authenticated using (public.is_executive());
create policy "executives mark prayed for" on public.prayer_requests
  for update to authenticated using (public.is_executive()) with check (public.is_executive());

-- ───────────── Contact messages (F8) ─────────────
create table if not exists public.contact_messages (
  id         bigint generated always as identity primary key,
  name       text not null,
  contact    text not null,
  subject    text,
  message    text not null check (char_length(message) between 1 and 3000),
  handled    boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.contact_messages enable row level security;
create policy "executives read messages" on public.contact_messages
  for select to authenticated using (public.is_executive());
create policy "executives mark handled" on public.contact_messages
  for update to authenticated using (public.is_executive()) with check (public.is_executive());

-- ───────────── Payments log (F5) — written only by the Paystack webhook ─────────────
create table if not exists public.payments (
  id             bigint generated always as identity primary key,
  reference      text not null unique,
  amount_kobo    bigint not null check (amount_kobo > 0),
  currency       text not null default 'NGN',
  category_id    text,
  category_label text,
  giver_name     text,
  giver_email    text,
  channel        text,
  paid_at        timestamptz not null,
  created_at     timestamptz not null default now()
);
alter table public.payments enable row level security;
create policy "executives read payments" on public.payments
  for select to authenticated using (public.is_executive());

create index if not exists prayer_requests_created_idx on public.prayer_requests (created_at desc);
create index if not exists contact_messages_created_idx on public.contact_messages (created_at desc);
create index if not exists payments_paid_idx on public.payments (paid_at desc);

-- ───────────── Who is on the list ─────────────
-- Add the backoffice Google accounts with supabase/snippets/add_executive.sql (SETUP.md §4).
