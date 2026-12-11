-- JCCF FUTA website: contact lists rework. Sessions (generations), offices, units, fellowship names,
-- seat rules, soft delete, a change history, and the public read for the Leadership page. Run after 0008.
--
-- Non-destructive and safe to run again: only adds tables, columns, functions, triggers, indexes and
-- policies. No row is deleted and no column is dropped. One index is swapped for a narrower copy
-- (contact_list_members_once_idx now ignores removed entries); that changes no data.
--
-- Who can see what (RLS on everywhere):
--   - anon: nothing in any table. Only public.public_leadership() is open to the website: it returns the
--     CURRENT session's Household Executives and Unit Assistants (name, office or unit, fellowship name,
--     photo) and nothing else. Never past sessions, emails, phones, birthdays or notes.
--   - signed-in executives (public.is_executive()): everything, through the backoffice.
--   - audit_log: executives read and add entries; nobody signed in can change or delete one.

-- ───────────── Sessions: one session = one generation ─────────────
create table if not exists public.sessions (
  id                uuid primary key default gen_random_uuid(),
  generation_number int  not null unique check (generation_number between 1 and 500),
  generation_name   text check (generation_name is null or char_length(generation_name) <= 120),
  theme             text check (theme is null or char_length(theme) <= 300),
  start_year        int  not null check (start_year between 1990 and 2100),
  end_year          int  not null,
  -- "2026/2027", or "2019/2021" for a session that ran longer (strikes).
  label             text generated always as (start_year::text || '/' || end_year::text) stored,
  is_current        boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint sessions_span check (end_year - start_year between 1 and 3)
);
create unique index if not exists sessions_label_idx on public.sessions (label);
-- At most one current session…
create unique index if not exists sessions_one_current_idx on public.sessions ((true)) where is_current;

-- …and exactly one once any session exists (checked at the end of each transaction, so switching the
-- current session inside public.set_current_session() is fine).
create or replace function public.sessions_exactly_one_current() returns trigger
language plpgsql set search_path = public as $$
begin
  if exists (select 1 from public.sessions) and (select count(*) from public.sessions where is_current) <> 1 then
    raise exception 'Exactly one session must be the current one.' using errcode = 'check_violation';
  end if;
  return null;
end $$;
drop trigger if exists sessions_exactly_one_current on public.sessions;
create constraint trigger sessions_exactly_one_current
  after insert or update or delete on public.sessions
  deferrable initially deferred
  for each row execute function public.sessions_exactly_one_current();

drop trigger if exists sessions_touch on public.sessions;
create trigger sessions_touch before update on public.sessions for each row execute function public.contacts_touch();

-- "2026/27", "2026-2027", "2019/2021" → "2026/2027" / "2019/2021". NULL when it isn't a session.
-- Same rules as normaliseSession() in lib/lists/sessions.ts.
create or replace function public.normalise_session_label(p text) returns text
language plpgsql immutable set search_path = public as $$
declare m text[]; s int; e int;
begin
  m := regexp_match(btrim(regexp_replace(coalesce(p, ''), '(?i)session|academic|year', ' ', 'g')), '^(\d{4})\s*[/\\ -]\s*(\d{2}|\d{4})$');
  if m is null then return null; end if;
  s := m[1]::int;
  if length(m[2]) = 2 then
    e := (s / 100) * 100 + m[2]::int;
    if e <= s then e := e + 100; end if;
  else
    e := m[2]::int;
  end if;
  if s < 1990 or s > 2100 or e - s < 1 or e - s > 3 then return null; end if;
  return s::text || '/' || e::text;
end $$;

-- ───────────── Offices and units (from the constitution; other names editable) ─────────────
create table if not exists public.household_offices (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique check (char_length(name) between 1 and 80),
  sort_order int  not null default 0,
  aliases    text[] not null default '{}',
  created_at timestamptz not null default now()
);
create table if not exists public.units (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique check (char_length(name) between 1 and 80),
  sort_order int  not null default 0,
  aliases    text[] not null default '{}',
  created_at timestamptz not null default now()
);

-- Constitution, Article 5 Section 1: the Household Executive, in order.
insert into public.household_offices (name, sort_order, aliases) values
  ('President', 1, array['Household President', 'Pres', 'Household Pres']),
  ('Vice President', 2, array['VP', 'V.P.', 'Vice-President', 'Vice Pres']),
  ('General Secretary', 3, array['GS', 'G.S.', 'Gen Sec', 'Gen. Sec.', 'Secretary']),
  ('Prayer/Evangelism Coordinator', 4, array['Prayer Coordinator', 'Prayer Secretary', 'Evangelism Coordinator', 'Prayer and Evangelism Coordinator', 'Prayer Sec']),
  ('Sisters Coordinator, Financial Secretary/Treasurer', 5, array['Sisters Coordinator & Financial Secretary/Treasurer', 'Financial Secretary/Treasurer', 'Financial Secretary', 'Treasurer', 'Sisters Coordinator', 'Fin Sec', 'Fin. Sec.', 'FS']),
  ('Public Relations Officer/Publicity Coordinator', 6, array['PRO/Publicity Coordinator', 'PRO', 'P.R.O.', 'Public Relations Officer', 'Publicity Coordinator', 'Publicity Secretary', 'Publicity']),
  ('Organizing Coordinator', 7, array['Organising Coordinator', 'Organizing Secretary', 'Organising Secretary', 'Transport & Organising Secretary', 'Organizing Sec', 'Organising Sec']),
  ('Ushering Coordinator', 8, array['Ushering']),
  ('Choir Coordinator', 9, array['Choir', 'Music Coordinator']),
  ('Drama Coordinator', 10, array['Drama'])
on conflict (name) do nothing;

-- Constitution, Article 5 Section 4: the Household units. Each has an assistant coordinator.
insert into public.units (name, sort_order, aliases) values
  ('Choir', 1, array['Choir Unit', 'Mass Choir', 'JCCF Mass Choir', 'Music']),
  ('Drama', 2, array['Drama Unit']),
  ('Publicity', 3, array['Publicity Unit', 'Media', 'PRO Unit']),
  ('Ushering', 4, array['Ushering Unit', 'Ushers']),
  ('Organizing', 5, array['Organizing Unit', 'Organising', 'Organising Unit'])
on conflict (name) do nothing;

-- ───────────── Fellowship names: alias → the Sanity fellowship id ─────────────
create table if not exists public.fellowship_aliases (
  id              uuid primary key default gen_random_uuid(),
  alias           citext not null unique check (char_length(alias) between 1 and 120),
  fellowship_id   text   not null check (char_length(fellowship_id) between 1 and 120),
  -- The fellowship's full name, stored with each alias so a match also gives the name to show.
  fellowship_name text   not null check (char_length(fellowship_name) between 1 and 160),
  created_at      timestamptz not null default now()
);
create index if not exists fellowship_aliases_fellowship_idx on public.fellowship_aliases (fellowship_id);

insert into public.fellowship_aliases (alias, fellowship_id, fellowship_name)
select a, v.id, v.full_name
from (values
  ('fellowship-alf', 'Abundant Life Fellowship', array['ALF', 'Abundant Life Fellowship', 'ALF (CACSA)', 'ALF CACSA']),
  ('fellowship-accf', 'All Christian Campus Fellowship', array['ACCF', 'All Christian Campus Fellowship']),
  ('fellowship-asf', 'Anglican Student Fellowship', array['ASF', 'Anglican Student Fellowship', 'Anglican Students Fellowship']),
  ('fellowship-apsm', 'Apply Praise Student Ministry', array['APSM', 'Apply Praise Student Ministry', 'Apply Praise']),
  ('fellowship-bsf', 'Baptist Student Fellowship', array['BSF', 'Baptist Student Fellowship', 'Baptist Students Fellowship']),
  ('fellowship-ccf-nifes', 'Campus Christian Fellowship – Nigeria Fellowship of Evangelical Students', array['CCF-NIFES', 'CCF NIFES', 'CCF/NIFES', 'NIFES', 'CCF', 'Campus Christian Fellowship', 'Campus Christian Fellowship – Nigeria Fellowship of Evangelical Students', 'Campus Christian Fellowship - Nigeria Fellowship of Evangelical Students']),
  ('fellowship-cyf', 'Chapel Youth Fellowship', array['CYF', 'Chapel Youth Fellowship']),
  ('fellowship-csf-folc', 'Charismatic Student Fellowship – Fountain of Life Community', array['CSF-FOLC', 'CSF FOLC', 'CSF/FOLC', 'CSF', 'FOLC', 'Charismatic Student Fellowship', 'Charismatic Student Fellowship – Fountain of Life Community', 'Charismatic Student Fellowship - Fountain of Life Community']),
  ('fellowship-csu', 'Cherubim and Seraphim Church Unification Campus Fellowship', array['CSU', 'C&S', 'C and S', 'Cherubim and Seraphim', 'Cherubim and Seraphim Church Unification Campus Fellowship']),
  ('fellowship-casor', 'Christ Ambassador Student Outreach', array['CASOR', 'Christ Ambassador Student Outreach', 'Christ Ambassadors Student Outreach']),
  ('fellowship-caccf', 'Christ Apostolic Church Campus Fellowship', array['CACCF', 'CAC Campus Fellowship', 'CAC CF', 'Christ Apostolic Church Campus Fellowship']),
  ('fellowship-cfi', 'Christian Fellowship International', array['CFi', 'Christian Fellowship International']),
  ('fellowship-esm', 'ECWA Student Ministry', array['ESM', 'ECWA Student Ministry', 'ECWA Students Ministry', 'ECWA']),
  ('fellowship-fsf', 'Foursquare Student Fellowship', array['FSF', 'Foursquare Student Fellowship', 'Foursquare']),
  ('fellowship-gsf', 'Gofamint Student Fellowship', array['GSF', 'Gofamint Student Fellowship', 'GOFAMINT', 'Gofamint Students Fellowship']),
  ('fellowship-hcf', 'Holiness Campus Fellowship', array['HCF', 'Holiness Campus Fellowship']),
  ('fellowship-lcf', 'Life Campus Fellowship', array['LCF', 'Life Campus Fellowship']),
  ('fellowship-mcf', 'Methodist Campus Fellowship', array['MCF', 'Methodist Campus Fellowship', 'Methodist']),
  ('fellowship-mfmcf', 'Mountain of Fire and Miracles Campus Fellowship', array['MFMCF', 'MFM', 'MFM CF', 'MFM Campus Fellowship', 'Mountain of Fire and Miracles Campus Fellowship']),
  ('fellowship-nlcf', 'New Life Campus Fellowship', array['NLCF', 'New Life Campus Fellowship']),
  ('fellowship-rcf', 'Redeemed Christian Fellowship', array['RCF', 'RCCF', 'Redeemed', 'Redeemed Christian Fellowship']),
  ('fellowship-rhemacf', 'Rhema Campus Fellowship', array['RhemaCF', 'Rhema CF', 'Rhema', 'Rhema Campus Fellowship']),
  ('fellowship-sucf', 'Scripture Union Campus Fellowship', array['SUCF', 'SU', 'Scripture Union', 'Scripture Union Campus Fellowship']),
  ('fellowship-tacesf', 'The African Church Evangelical Students Fellowship', array['TACESF', 'African Church', 'TAC ESF', 'The African Church Evangelical Students Fellowship']),
  ('fellowship-tacsfon', 'The Apostolic Church Student Fellowship of Nigeria', array['TACSFON', 'TAC', 'Apostolic Church', 'The Apostolic Church Student Fellowship of Nigeria']),
  -- The Household Executive on the Committee of Presidents: recorded for JCCF itself, never a fellowship seat.
  ('jccf-household', 'JCCF Household Executive', array['JCCF', 'JCCF FUTA', 'JCCF Household', 'Household Executive']),
  ('fellowship-wcf', 'Winners’ Campus Fellowship', array['WCF', 'Winners Campus Fellowship', 'Winners’ Campus Fellowship', 'Winner''s Campus Fellowship', 'Winners'])
) as v(id, full_name, aliases), unnest(v.aliases) as a
on conflict (alias) do nothing;

-- ───────────── People and memberships: new columns ─────────────
alter table public.contacts
  add column if not exists title      text check (title is null or char_length(title) <= 40),   -- Prof., Rev., Dr.
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by text;
create index if not exists contacts_deleted_idx on public.contacts (deleted_at) where deleted_at is not null;

alter table public.contact_list_members
  add column if not exists session_id      uuid references public.sessions (id) on delete restrict,
  add column if not exists fellowship_id   text check (fellowship_id is null or char_length(fellowship_id) <= 120),
  add column if not exists fellowship_name text check (fellowship_name is null or char_length(fellowship_name) <= 160),
  add column if not exists office_id       uuid references public.household_offices (id) on delete restrict,
  add column if not exists unit_id         uuid references public.units (id) on delete restrict,
  -- Household Executives only: one photo per person per generation (Cloudinary).
  add column if not exists photo_public_id text check (photo_public_id is null or char_length(photo_public_id) <= 300),
  add column if not exists photo_url       text check (photo_url is null or photo_url ~ '^https://res\.cloudinary\.com/'),
  add column if not exists deleted_at      timestamptz,
  add column if not exists deleted_by      text,
  -- The seat this entry fills (see lib/lists/rules.ts), set by the trigger below. NULL: no seat.
  add column if not exists seat            text;

create index if not exists contact_list_members_session_idx on public.contact_list_members (session_id);
create index if not exists contact_list_members_deleted_idx on public.contact_list_members (deleted_at) where deleted_at is not null;

-- The same person, list, position and session once: removed entries no longer count.
drop index if exists public.contact_list_members_once_idx;
create unique index if not exists contact_list_members_once_live_idx
  on public.contact_list_members (contact_id, list_id, (coalesce(position, '')), (coalesce(session, '')))
  where deleted_at is null;

-- Keeps each entry's seat, current/past and photo rules in step with its list and session.
create or replace function public.contact_member_sync() returns trigger
language plpgsql set search_path = public as $$
declare v_slug text; v_cur boolean;
begin
  select slug into v_slug from public.contact_lists where id = new.list_id;

  -- Session lists: current/past comes from the session.
  if new.session_id is not null and v_slug in ('committee-of-presidents', 'committee-of-general-secretaries', 'household-executives', 'jccf-unit-assistants') then
    select is_current into v_cur from public.sessions where id = new.session_id;
    new.is_current := coalesce(v_cur, false);
    new.session := coalesce((select label from public.sessions where id = new.session_id), new.session);
  end if;

  if v_slug is distinct from 'household-executives' then
    new.photo_public_id := null;
    new.photo_url := null;
  end if;

  new.seat := case
    when new.deleted_at is not null then null
    when v_slug = 'committee-of-presidents' and new.session_id is not null and new.fellowship_id is not null and new.fellowship_id <> 'jccf-household'
      then 'cop|' || new.session_id || '|' || new.fellowship_id
    when v_slug = 'committee-of-general-secretaries' and new.session_id is not null and new.fellowship_id is not null and new.fellowship_id <> 'jccf-household'
      then 'cogs|' || new.session_id || '|' || new.fellowship_id
    when v_slug = 'household-executives' and new.session_id is not null and new.office_id is not null
      then 'hx|' || new.session_id || '|' || new.office_id
    when v_slug = 'jccf-unit-assistants' and new.session_id is not null and new.unit_id is not null
      then 'ua|' || new.session_id || '|' || new.unit_id
    when v_slug = 'school-officials' and new.is_current and nullif(btrim(coalesce(new.position, '')), '') is not null
      then 'so|' || lower(regexp_replace(btrim(new.position), '\s+', ' ', 'g'))
    else null
  end;
  return new;
end $$;
drop trigger if exists contact_member_sync on public.contact_list_members;
create trigger contact_member_sync before insert or update on public.contact_list_members
  for each row execute function public.contact_member_sync();

-- ───────────── Matching the old free-text values (safe to run again) ─────────────
-- Sessions: an entry's typed session ("2026/27") → the session with that label. Entries whose session
-- doesn't exist yet stay unmatched and show under "Needs your attention". Nothing is guessed.
create or replace function public.link_member_sessions() returns int
language plpgsql security invoker set search_path = public as $$
declare n int;
begin
  update public.contact_list_members m
     set session_id = s.id
    from public.sessions s
   where m.session_id is null
     and m.session is not null
     and public.normalise_session_label(m.session) = s.label;
  get diagnostics n = row_count;
  return n;
end $$;

-- Fellowships, offices and units by exact name or alias (any case). Anything else stays unmatched.
create or replace function public.link_member_names() returns int
language plpgsql security invoker set search_path = public as $$
declare n int := 0; k int;
begin
  -- Fellowship: from the person's fellowship, on lists that record one.
  update public.contact_list_members m
     set fellowship_id = a.fellowship_id, fellowship_name = a.fellowship_name
    from public.contacts c, public.fellowship_aliases a, public.contact_lists l
   where m.fellowship_id is null and c.id = m.contact_id and l.id = m.list_id
     and l.slug in ('committee-of-presidents', 'committee-of-general-secretaries', 'household-executives', 'jccf-unit-assistants', 'alumni')
     and c.fellowship is not null and a.alias = btrim(c.fellowship)::citext;
  get diagnostics k = row_count; n := n + k;

  -- Office: Household Executives' position.
  update public.contact_list_members m
     set office_id = o.id
    from public.household_offices o, public.contact_lists l
   where m.office_id is null and l.id = m.list_id and l.slug = 'household-executives'
     and m.position is not null
     and (lower(btrim(m.position)) = lower(o.name) or lower(btrim(m.position)) = any (select lower(x) from unnest(o.aliases) x));
  get diagnostics k = row_count; n := n + k;

  -- Unit: Unit Assistants' position ("Choir", "Choir Unit", "Choir Assistant").
  update public.contact_list_members m
     set unit_id = u.id
    from public.units u, public.contact_lists l
   where m.unit_id is null and l.id = m.list_id and l.slug = 'jccf-unit-assistants'
     and m.position is not null
     and (lower(regexp_replace(btrim(m.position), '\s*(assistant|coordinator|assistant coordinator)\s*', '', 'gi')) = lower(u.name)
          or lower(btrim(m.position)) = lower(u.name)
          or lower(btrim(m.position)) = any (select lower(x) from unnest(u.aliases) x));
  get diagnostics k = row_count; n := n + k;
  return n;
end $$;

select public.link_member_sessions();
select public.link_member_names();
-- Work out every existing entry's seat (the trigger runs on update).
update public.contact_list_members set seat = null;

-- ───────────── Seat rules ─────────────
-- Seats with more than one person in them. The backoffice lists these under "Needs your attention".
create or replace function public.seat_rule_problems()
returns table (list_slug text, seat text, member_ids uuid[], people int)
language sql stable security invoker set search_path = public as $$
  select l.slug, m.seat, array_agg(m.id order by m.created_at), count(*)::int
    from public.contact_list_members m
    join public.contact_lists l on l.id = m.list_id
   where m.seat is not null and m.deleted_at is null
   group by l.slug, m.seat
  having count(*) > 1;
$$;

-- Which seat rules the database is enforcing yet (each has its own unique index).
create or replace function public.seat_rules_status()
returns table (code text, enforced boolean)
language sql stable security invoker set search_path = public as $$
  select c, exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'contact_list_members_seat_' || c)
    from unnest(array['cop', 'cogs', 'hx', 'ua', 'so']) as c;
$$;

-- One unique index per list. A list whose existing entries already break its rule is skipped (with a
-- notice); resolve those under "Needs your attention", then run 0010_seat_rules.sql.
do $$
declare k text;
begin
  foreach k in array array['cop', 'cogs', 'hx', 'ua', 'so'] loop
    if not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'contact_list_members_seat_' || k) then
      if exists (select 1 from public.contact_list_members where seat like k || '|%' group by seat having count(*) > 1) then
        raise notice 'Seat rule "%" is not switched on yet: some seats have more than one person. Resolve them in Admin → Contact lists → Needs your attention, then run 0010_seat_rules.sql.', k;
      else
        execute format('create unique index %I on public.contact_list_members (seat) where seat like %L', 'contact_list_members_seat_' || k, k || '|%');
      end if;
    end if;
  end loop;
end $$;

-- ───────────── Switching the current session ─────────────
-- Makes one session current and updates every session-list entry's current/past to match. Nothing is deleted.
create or replace function public.set_current_session(p_id uuid) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if not exists (select 1 from public.sessions where id = p_id) then
    raise exception 'That session doesn''t exist.';
  end if;
  update public.sessions set is_current = false where is_current and id <> p_id;
  update public.sessions set is_current = true where id = p_id and not is_current;
  update public.contact_list_members m
     set is_current = (m.session_id = p_id)
    from public.contact_lists l
   where l.id = m.list_id and m.session_id is not null
     and l.slug in ('committee-of-presidents', 'committee-of-general-secretaries', 'household-executives', 'jccf-unit-assistants');
end $$;

-- ───────────── Change history ─────────────
create table if not exists public.audit_log (
  id         bigint generated always as identity primary key,
  actor      text not null check (char_length(actor) between 1 and 254),   -- the executive's sign-in email
  action     text not null check (action in ('added', 'changed', 'removed from list', 'deleted', 'restored',
                                             'imported', 'exported', 'replaced in seat', 'deleted permanently')),
  list_slug  text,
  contact_id uuid,          -- no foreign key: entries outlive the person (names are wiped when they're purged)
  member_id  uuid,
  summary    text not null check (char_length(summary) between 1 and 600),
  before     jsonb,
  after      jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_log_created_idx on public.audit_log (created_at desc);
create index if not exists audit_log_contact_idx on public.audit_log (contact_id, created_at desc);

-- ───────────── RLS and grants ─────────────
do $$
declare t text;
begin
  foreach t in array array['sessions', 'household_offices', 'units', 'fellowship_aliases'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, public', t);
    execute format('drop policy if exists "executives only" on public.%I', t);
    execute format('create policy "executives only" on public.%I for all to authenticated using (public.is_executive()) with check (public.is_executive())', t);
    execute format('grant select, insert, update on table public.%I to authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end $$;
-- Sessions, offices and units are never deleted from the backoffice; aliases can be.
grant delete on table public.fellowship_aliases to authenticated;

alter table public.audit_log enable row level security;
revoke all on table public.audit_log from anon, public;
drop policy if exists "executives read history" on public.audit_log;
create policy "executives read history" on public.audit_log for select to authenticated using (public.is_executive());
drop policy if exists "executives add history" on public.audit_log;
create policy "executives add history" on public.audit_log for insert to authenticated with check (public.is_executive());
grant select, insert on table public.audit_log to authenticated;
grant all on table public.audit_log to service_role;
grant usage on all sequences in schema public to authenticated, service_role;

-- The old free-text session is kept (it's shown in exports and history), but people are never purged from
-- the backoffice: only the daily job removes people deleted more than 30 days ago (lib/lists/purge.ts).
revoke delete on table public.contacts from authenticated;
revoke delete on table public.contact_list_members from authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'public.link_member_sessions()', 'public.link_member_names()', 'public.seat_rule_problems()',
    'public.seat_rules_status()', 'public.set_current_session(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

-- ───────────── Public read for the Leadership page ─────────────
-- SECURITY DEFINER: runs as the table owner, so the website (anon) can call it without any access to the
-- tables. It returns the CURRENT session only, and only these fields. Never email, phone, birthday or notes.
create or replace function public.public_leadership() returns jsonb
language sql stable security definer set search_path = public as $$
  with cur as (select id, generation_number, generation_name, label, theme from public.sessions where is_current limit 1)
  select case when not exists (select 1 from cur) then null else jsonb_build_object(
    'session', (select jsonb_build_object('generation_number', generation_number, 'generation_name', generation_name, 'label', label, 'theme', theme) from cur),
    'executives', coalesce((
      select jsonb_agg(jsonb_build_object('full_name', c.full_name, 'office', o.name, 'fellowship', m.fellowship_name, 'photo_url', m.photo_url)
                       order by o.sort_order, c.full_name)
        from public.contact_list_members m
        join cur on cur.id = m.session_id
        join public.contact_lists l on l.id = m.list_id and l.slug = 'household-executives'
        join public.contacts c on c.id = m.contact_id and c.deleted_at is null
        join public.household_offices o on o.id = m.office_id
       where m.deleted_at is null), '[]'::jsonb),
    'assistants', coalesce((
      select jsonb_agg(jsonb_build_object('full_name', c.full_name, 'unit', u.name, 'fellowship', m.fellowship_name)
                       order by u.sort_order, c.full_name)
        from public.contact_list_members m
        join cur on cur.id = m.session_id
        join public.contact_lists l on l.id = m.list_id and l.slug = 'jccf-unit-assistants'
        join public.contacts c on c.id = m.contact_id and c.deleted_at is null
        join public.units u on u.id = m.unit_id
       where m.deleted_at is null), '[]'::jsonb)
  ) end;
$$;
revoke all on function public.public_leadership() from public;
grant execute on function public.public_leadership() to anon, authenticated, service_role;

notify pgrst, 'reload schema';
