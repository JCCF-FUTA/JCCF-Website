-- JCCF FUTA website: contact form categories, the executives' inbox, and counselling privacy. Run after 0007.
-- Non-destructive and safe to run again: only adds columns, a notes table, indexes, a guard and policies.
-- Existing messages stay as they are (they become "General inquiry"; ones already marked handled count as read).
--
-- Who can see what (RLS stays ON):
--   - anon: nothing. The contact form posts to the Next.js API route, which inserts with the server key.
--   - signed-in executives (public.is_executive()): read every message and change only its inbox state
--     (read, archived, attended), and read and add follow-up notes. Nobody can change what was sent.
--   - delete: no policy and no grant, for anyone signed in. Counselling messages can't be deleted even
--     with the server key (trigger below), and a counselling message can't be re-labelled to dodge that.

alter table public.contact_messages
  add column if not exists category     text not null default 'general',
  add column if not exists email        citext,
  add column if not exists phone        text,
  add column if not exists organisation text,
  add column if not exists reach_by     text,
  add column if not exists read_at      timestamptz,
  add column if not exists archived_at  timestamptz,
  add column if not exists attended_at  timestamptz,
  add column if not exists attended_by  text,
  -- Keyed hash of the sender's IP, for rate limiting only. The IP itself is never stored.
  add column if not exists ip_hash      text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'contact_messages_category_check') then
    alter table public.contact_messages add constraint contact_messages_category_check
      check (category in ('general', 'programmes', 'collaborations', 'report', 'counselling', 'others'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'contact_messages_reach_by_check') then
    alter table public.contact_messages add constraint contact_messages_reach_by_check
      check (reach_by is null or reach_by in ('email', 'phone', 'whatsapp'));
  end if;
end $$;

-- Messages already marked handled in the old inbox count as read.
update public.contact_messages set read_at = created_at where handled and read_at is null;

create index if not exists contact_messages_category_idx on public.contact_messages (category, created_at desc);
create index if not exists contact_messages_ip_rate_idx on public.contact_messages (ip_hash, created_at desc) where ip_hash is not null;
create index if not exists contact_messages_email_rate_idx on public.contact_messages (email, created_at desc) where email is not null;

alter table public.contact_messages enable row level security;
-- 0001 already has: "executives read messages" (select) and "executives mark handled" (update), both is_executive().

-- Signed-in roles never insert or delete here, and may update only the inbox-state columns.
revoke insert, delete on table public.contact_messages from anon, authenticated;
revoke update on table public.contact_messages from anon, authenticated;
grant update (handled, read_at, archived_at, attended_at, attended_by) on table public.contact_messages to authenticated;
grant select on table public.contact_messages to authenticated;
grant all on table public.contact_messages to service_role;

-- Counselling messages are kept permanently, readable only by executives.
create or replace function public.keep_counselling_messages()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' and old.category = 'counselling' then
    raise exception 'Counselling messages are kept permanently and cannot be deleted.';
  end if;
  if tg_op = 'UPDATE' and old.category = 'counselling' and new.category is distinct from old.category then
    raise exception 'A counselling message can''t be moved to another category.';
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists keep_counselling_messages on public.contact_messages;
create trigger keep_counselling_messages
  before update or delete on public.contact_messages
  for each row execute function public.keep_counselling_messages();

-- Rate limit check for the contact form (server key only). Called with supabase.rpc() so the sender's
-- email address travels in the POST body, never in a request URL (see 0007).
create or replace function public.contact_too_many(
  p_ip_hash text, p_email text, p_ip_max int, p_ip_minutes int, p_email_max int, p_email_minutes int)
returns boolean
language sql stable security invoker set search_path = public as $$
  select
    (select count(*) from public.contact_messages
      where ip_hash = p_ip_hash and created_at > now() - make_interval(mins => p_ip_minutes)) >= p_ip_max
    or
    (select count(*) from public.contact_messages
      where email = p_email::citext and created_at > now() - make_interval(mins => p_email_minutes)) >= p_email_max;
$$;
revoke all on function public.contact_too_many(text, text, int, int, int, int) from public, anon, authenticated;
grant execute on function public.contact_too_many(text, text, int, int, int, int) to service_role;

-- ───────────── Follow-up notes (executives only; never public, never emailed) ─────────────
create table if not exists public.contact_message_notes (
  id         bigint generated always as identity primary key,
  message_id bigint not null references public.contact_messages (id) on delete restrict,
  body       text not null check (char_length(body) between 1 and 2000),
  author     text not null,
  created_at timestamptz not null default now()
);
alter table public.contact_message_notes enable row level security;

drop policy if exists "executives read notes" on public.contact_message_notes;
create policy "executives read notes" on public.contact_message_notes
  for select to authenticated using (public.is_executive());
drop policy if exists "executives add notes" on public.contact_message_notes;
create policy "executives add notes" on public.contact_message_notes
  for insert to authenticated with check (public.is_executive());
-- No update or delete policy: a note, once written, stays.

create index if not exists contact_message_notes_message_idx on public.contact_message_notes (message_id, created_at);

grant select, insert on table public.contact_message_notes to authenticated;
grant all on table public.contact_message_notes to service_role;
grant usage on all sequences in schema public to authenticated, service_role;

-- Let the API see the new columns and function straight away.
notify pgrst, 'reload schema';
