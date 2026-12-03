-- JCCF FUTA website: newsletter list kept in step with Brevo.
-- Run after 0001_init.sql, in Supabase → SQL editor (or: supabase db push).
--
-- Supabase is the source of truth for sign-ups. Each new subscriber is also added to the Brevo list,
-- where newsletters are written and sent (never from the site). If the Brevo call fails, the row stays
-- here with brevo_synced_at empty, and /backoffice/newsletters can send it again.

alter table public.newsletter_subscribers
  add column if not exists brevo_synced_at timestamptz;

create index if not exists newsletter_subscribers_unsynced_idx
  on public.newsletter_subscribers (created_at) where brevo_synced_at is null;
