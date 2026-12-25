-- Group 16: confirmed first names for recipient greetings.
-- RLS is unchanged. No existing columns are changed or dropped.
alter table public.contacts
  add column if not exists first_name text null;

comment on column public.contacts.first_name is 'Executive-confirmed given name used in emails; never auto-derived at send time.';
