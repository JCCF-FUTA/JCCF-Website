-- Add the historical sessions without changing any existing session except a missing current name.
-- Keep the stored label values while removing the generated expression so a three-year label can be stored.
alter table public.sessions
  alter column label drop expression if exists;

create or replace function public.sessions_set_label() returns trigger
language plpgsql set search_path = public as $$
begin
  new.label := case when new.end_year = new.start_year + 2
    then new.start_year::text || '/' || (new.start_year + 1)::text || '/' || new.end_year::text
    else new.start_year::text || '/' || new.end_year::text
  end;
  return new;
end $$;

create trigger sessions_set_label before insert or update of start_year, end_year on public.sessions
for each row execute function public.sessions_set_label();

create or replace function public.normalise_session_label(p text) returns text
language plpgsql immutable set search_path = public as $$
declare parts text[]; years int[]; s int; e int; i int;
begin
  if btrim(coalesce(p, '')) ~ '^\d{4}/\d{2}$' then
    parts := string_to_array(btrim(p), '/');
    s := parts[1]::int;
    e := (s / 100) * 100 + parts[2]::int;
    if e <= s then e := e + 100; end if;
    parts := array[s::text, e::text];
  elsif btrim(coalesce(p, '')) ~ '^\d{4}/\d{4}(/\d{4})?$' then
    parts := string_to_array(btrim(p), '/');
  else
    return null;
  end if;
  years := parts::int[];
  if years[1] < 1990 or years[array_length(years, 1)] > 2100 then return null; end if;
  for i in 2..array_length(years, 1) loop
    if years[i] <> years[i - 1] + 1 then return null; end if;
  end loop;
  return array_to_string(years, '/');
end $$;

update public.sessions
set generation_name = 'The Lord''s Watchmen'
where generation_number = 29 and generation_name is null;

insert into public.sessions (generation_number, generation_name, start_year, end_year, is_current)
select v.generation_number, v.generation_name, v.start_year, v.end_year, false
from (values
  (1, null::text, 1996, 1997),
  (2, null::text, 1997, 1998),
  (3, null::text, 1998, 1999),
  (4, null::text, 1999, 2000),
  (5, null::text, 2000, 2001),
  (6, null::text, 2001, 2002),
  (7, null::text, 2003, 2004),
  (8, null::text, 2004, 2005),
  (9, null::text, 2005, 2006),
  (10, null::text, 2006, 2007),
  (11, null::text, 2007, 2008),
  (12, 'Joel Company', 2008, 2009),
  (13, 'Nehemiah Company', 2009, 2010),
  (14, 'David Company', 2010, 2011),
  (15, 'Jehoshaphat''s Company', 2011, 2012),
  (16, 'Paul''s Company', 2012, 2013),
  (17, 'Christ Ambassadors', 2013, 2014),
  (18, 'The Royal Priesthood', 2014, 2015),
  (19, 'Men of Issachar', 2015, 2016),
  (20, 'Able Ministers of the New Covenant', 2016, 2017),
  (21, 'Envoys of His Presence', 2017, 2018),
  (22, 'Witnesses', 2018, 2019),
  (23, 'Heirs of Promise', 2019, 2021),
  (24, 'Faithful Stewards', 2021, 2022),
  (25, 'God''s Channel', 2022, 2023),
  (26, 'Co-labourers', 2023, 2024),
  (27, 'Ark of His Glory', 2024, 2025),
  (28, 'The Restorers', 2025, 2026)
) as v(generation_number, generation_name, start_year, end_year)
where not exists (
  select 1 from public.sessions existing
  where existing.generation_number = v.generation_number
);
