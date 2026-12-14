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
