-- Alumni generation metadata belongs to the membership, because a person may have more than one alumni role.
alter table public.contact_list_members
  add column if not exists generation_number smallint,
  add column if not exists generation_name text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.contact_list_members'::regclass
      and conname = 'contact_list_members_generation_number_check'
  ) then
    alter table public.contact_list_members
      add constraint contact_list_members_generation_number_check
      check (generation_number is null or generation_number between 1 and 99);
  end if;
end $$;

create index if not exists contact_list_members_generation_number_idx
  on public.contact_list_members (generation_number);
