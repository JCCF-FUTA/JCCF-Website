-- ─────────────────────────────────────────────────────────────────────────────
-- Who can open the JCCF FUTA backoffice (/backoffice).
--
-- public.executives is the only list. Each row is a Google account email; that account then signs in
-- with "Sign in with Google". Everyone on the list sees everything (there are no roles), so keep the
-- list short: the shared Household Google account, plus whoever maintains the site.
--
-- Run in Supabase → SQL editor, after migrations 0001 and 0002. Replace <EMAIL> (and the label).
-- Emails are never written in the code; this table is the source of truth.
-- ─────────────────────────────────────────────────────────────────────────────

insert into public.executives (email, label)
values (lower('<EMAIL>'), '<LABEL>')            -- label e.g. 'Shared Household account' or 'Developer'
on conflict (email) do update set label = excluded.label;

-- See the list:
-- select email, label, created_at from public.executives order by created_at;

-- Remove an account (it can still sign in to Google, but /backoffice shows "not on the list"):
-- delete from public.executives where email = lower('<EMAIL>');
