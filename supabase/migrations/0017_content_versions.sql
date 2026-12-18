-- JCCF FUTA website: publish history for Settings (/backoffice/settings/history). Run after 0016.
-- Non-destructive and safe to run again: it adds one table, an index, policies and grants.
-- Nothing is dropped, deleted or retyped.
--
-- Run it in the Supabase dashboard → SQL Editor → New query → paste this file → Run.

-- ═════════════ Content versions ═════════════
-- Every publish from the backoffice (site settings, Give page, join guide, programme types, units, blog,
-- advisers, programmes) keeps a copy of the document as it was just before, so "Undo last publish" can put
-- it back. The documents are the website's public content (Sanity's dataset is public); nothing private is
-- copied here. A readable line for each publish also goes in audit_log (area 'content').
create table if not exists public.content_versions (
  id          bigint generated always as identity primary key,
  doc_id      text not null check (char_length(doc_id) between 1 and 200),
  doc_type    text not null check (char_length(doc_type) between 1 and 80),
  label       text not null check (char_length(label) between 1 and 300),
  before      jsonb,          -- null when the publish created the document
  after       jsonb,
  actor       text not null check (char_length(actor) <= 254),
  created_at  timestamptz not null default now(),
  undone_at   timestamptz,
  undone_by   text check (undone_by is null or char_length(undone_by) <= 254)
);
create index if not exists content_versions_doc_idx on public.content_versions (doc_id, created_at desc);
create index if not exists content_versions_created_idx on public.content_versions (created_at desc);

-- Executives read the history, add to it and mark an entry undone. Nobody can delete an entry.
alter table public.content_versions enable row level security;
revoke all on table public.content_versions from anon, public;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'content_versions' and policyname = 'executives read') then
    create policy "executives read" on public.content_versions for select to authenticated using (public.is_executive());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'content_versions' and policyname = 'executives add') then
    create policy "executives add" on public.content_versions for insert to authenticated with check (public.is_executive());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'content_versions' and policyname = 'executives mark undone') then
    create policy "executives mark undone" on public.content_versions for update to authenticated using (public.is_executive()) with check (public.is_executive());
  end if;
end $$;
grant select, insert on table public.content_versions to authenticated;
grant update (undone_at, undone_by) on table public.content_versions to authenticated;
grant all on table public.content_versions to service_role;
