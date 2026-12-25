-- Alumni generation history is linked to the shared sessions table; other lists remain unlinked.
alter table public.contact_list_members
  add column if not exists session_id uuid null references public.sessions(id);

create index if not exists contact_list_members_session_idx
  on public.contact_list_members (session_id);
