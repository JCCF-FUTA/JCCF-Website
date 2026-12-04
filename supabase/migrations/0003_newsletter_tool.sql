-- JCCF FUTA website: the backoffice newsletter tool (NEWSLETTER-TOOL.md).
-- Run after 0001 and 0002, in Supabase → SQL editor (or: supabase db push). Safe to run twice.
--
-- Newsletters are written, sent and tracked in /backoffice/newsletters. Brevo only delivers them
-- (transactional API, free plan 300 emails a day); nobody needs to open Brevo.
-- Every table: RLS on; only accounts in public.executives (signed in with Google) can read or write.
-- The send queue, cron and webhooks use the server's secret key.

-- ───────────── Subscribers: one row per address we may email ─────────────
-- newsletter_subscribers (from 0001) becomes the contact list for every send. Each address has a status
-- and its own unsubscribe link. People who were only sent a letter (fellowship presidents, an imported
-- list, a one-off address) get a row too, so they can unsubscribe, but with on_newsletter = false:
-- they are not part of "All subscribers".
alter table public.newsletter_subscribers
  add column if not exists name              text,
  add column if not exists status            text not null default 'active',
  add column if not exists on_newsletter     boolean not null default true,
  add column if not exists consent_at        timestamptz,
  add column if not exists consent_note      text,
  add column if not exists unsubscribe_token uuid not null default gen_random_uuid(),
  add column if not exists unsubscribed_at   timestamptz,
  add column if not exists tags              text[] not null default '{}';

-- Website sign-ups agreed when they subscribed.
update public.newsletter_subscribers set consent_at = created_at where consent_at is null;
alter table public.newsletter_subscribers alter column consent_at set default now();
alter table public.newsletter_subscribers alter column consent_at set not null;

do $$ begin
  alter table public.newsletter_subscribers add constraint newsletter_subscribers_status_check
    check (status in ('active', 'unsubscribed', 'bounced', 'complained'));
exception when duplicate_object then null; end $$;

create unique index if not exists newsletter_subscribers_token_idx on public.newsletter_subscribers (unsubscribe_token);
create index if not exists newsletter_subscribers_status_idx on public.newsletter_subscribers (status, on_newsletter);

-- 0001 let executives read and remove subscribers; the tool also adds, imports and edits them.
drop policy if exists "executives add subscribers" on public.newsletter_subscribers;
create policy "executives add subscribers" on public.newsletter_subscribers
  for insert to authenticated with check (public.is_executive());
drop policy if exists "executives edit subscribers" on public.newsletter_subscribers;
create policy "executives edit subscribers" on public.newsletter_subscribers
  for update to authenticated using (public.is_executive()) with check (public.is_executive());

-- ───────────── Saved lists (imported CSVs) ─────────────
create table if not exists public.audiences (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 80),
  kind       text not null default 'imported' check (kind in ('subscribers', 'fellowship_presidents', 'imported', 'custom')),
  created_by text,
  created_at timestamptz not null default now()
);
create table if not exists public.audience_members (
  audience_id  uuid not null references public.audiences (id) on delete cascade,
  email        citext not null,
  name         text,
  consent_note text,
  created_at   timestamptz not null default now(),
  primary key (audience_id, email)
);

-- ───────────── Campaigns (one newsletter, letter or announcement) ─────────────
create table if not exists public.campaigns (
  id               uuid primary key default gen_random_uuid(),
  template         text not null default 'newsletter' check (template in ('newsletter', 'letter', 'announcement')),
  subject          text not null default '',
  preheader        text not null default '',
  content          jsonb not null default '{}'::jsonb,   -- { doc: TipTap JSON, hero, letter, announcement }
  signature_office text,
  audience         jsonb not null default '{"subscribers": true}'::jsonb,
  status           text not null default 'draft'
                     check (status in ('draft', 'test_sent', 'scheduled', 'sending', 'sent', 'cancelled', 'failed')),
  scheduled_at     timestamptz,
  html_snapshot    text,          -- frozen at send time: what every recipient got
  text_snapshot    text,
  total_recipients int,
  test_hash        text,          -- fingerprint of the version that was test-sent; Send needs it to match
  tested_at        timestamptz,
  last_error       text,          -- the last Brevo problem, shown on the campaign page
  created_by       text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  sent_started_at  timestamptz,
  sent_finished_at timestamptz
);
create index if not exists campaigns_status_idx on public.campaigns (status, created_at desc);

create table if not exists public.campaign_recipients (
  id               bigint generated always as identity primary key,
  campaign_id      uuid not null references public.campaigns (id) on delete cascade,
  email            citext not null,
  name             text,
  subscriber_id    bigint references public.newsletter_subscribers (id) on delete set null,
  reason           text not null default 'subscribed' check (reason in ('subscribed', 'president', 'imported', 'direct')),
  status           text not null default 'queued'
                     check (status in ('queued', 'sending', 'sent', 'delivered', 'opened', 'clicked', 'bounced',
                                       'complained', 'unsubscribed', 'failed', 'cancelled')),
  brevo_message_id text,
  queued_at        timestamptz not null default now(),
  sent_at          timestamptz,
  delivered_at     timestamptz,
  first_opened_at  timestamptz,
  open_count       int not null default 0,
  first_clicked_at timestamptz,
  click_count      int not null default 0,
  last_event_at    timestamptz,
  error            text,
  unique (campaign_id, email)
);
create index if not exists campaign_recipients_queue_idx on public.campaign_recipients (campaign_id, status);
create index if not exists campaign_recipients_message_idx on public.campaign_recipients (brevo_message_id);
create index if not exists campaign_recipients_subscriber_idx on public.campaign_recipients (subscriber_id);

-- Raw Brevo webhook log (Phase B), idempotent.
create table if not exists public.email_events (
  id               bigint generated always as identity primary key,
  brevo_message_id text,
  email            citext,
  event            text not null,
  link             text,
  occurred_at      timestamptz not null,
  payload          jsonb not null default '{}'::jsonb,
  unique (brevo_message_id, event, occurred_at)
);

-- Emails sent per day (Africa/Lagos date), tests included, so we stay under Brevo's daily allowance.
create table if not exists public.send_budget (
  day  date primary key,
  sent int not null default 0 check (sent >= 0)
);

-- ───────────── RLS: executives only ─────────────
do $$
declare t text;
begin
  foreach t in array array['audiences', 'audience_members', 'campaigns', 'campaign_recipients', 'email_events', 'send_budget'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "executives only" on public.%I', t);
    execute format('create policy "executives only" on public.%I for all to authenticated using (public.is_executive()) with check (public.is_executive())', t);
  end loop;
end $$;

-- ───────────── Per-campaign counts for the dashboard ─────────────
-- security_invoker: the view reads campaign_recipients as the signed-in user, so RLS still applies.
-- Created here only if missing: 0005 replaces it with a wider version, which re-running this file keeps.
do $$ begin
  if to_regclass('public.campaign_stats') is null then
    create view public.campaign_stats with (security_invoker = true) as
    select campaign_id,
      count(*) filter (where status in ('sent', 'delivered', 'opened', 'clicked', 'bounced', 'complained', 'unsubscribed')) as sent,
      count(*) filter (where status in ('queued', 'sending')) as waiting,
      count(*) filter (where status = 'failed') as failed,
      count(*) filter (where status = 'cancelled') as cancelled
    from public.campaign_recipients
    group by campaign_id;
  end if;
end $$;

-- ───────────── The send queue (called by the server with the secret key only) ─────────────
-- Claims the next batch: as many queued recipients as today's allowance leaves, from the oldest campaign
-- that is sending, newest subscribers first. Rows become 'sending' and the day's count goes up in the
-- same transaction, so two runs at once (Send now + cron) can't send the same email twice or overspend.
create or replace function public.newsletter_claim_batch(p_cap int, p_max int default 1000)
returns table (id bigint, campaign_id uuid, email text, name text, reason text, unsubscribe_token uuid)
language plpgsql set search_path = public as $$
#variable_conflict use_column
declare
  v_day      date := (now() at time zone 'Africa/Lagos')::date;
  v_used     int;
  v_campaign uuid;
  v_n        int;
begin
  insert into send_budget (day, sent) values (v_day, 0) on conflict (day) do nothing;
  select b.sent into v_used from send_budget b where b.day = v_day for update;
  if p_cap - v_used <= 0 then return; end if;

  select c.id into v_campaign
  from campaigns c
  where c.status = 'sending'
    and exists (select 1 from campaign_recipients r where r.campaign_id = c.id and r.status = 'queued')
  order by c.sent_started_at nulls last, c.created_at
  limit 1;
  if v_campaign is null then return; end if;

  return query
  with picked as (
    select r.id from campaign_recipients r
    where r.campaign_id = v_campaign and r.status = 'queued'
    order by r.subscriber_id desc nulls last, r.id
    limit least(p_cap - v_used, p_max)
    for update skip locked
  ), claimed as (
    update campaign_recipients r set status = 'sending', sent_at = now(), error = null
    from picked where r.id = picked.id
    returning r.id, r.campaign_id, r.email, r.name, r.reason, r.subscriber_id
  )
  select c.id, c.campaign_id, c.email::text, c.name, c.reason, s.unsubscribe_token
  from claimed c left join newsletter_subscribers s on s.id = c.subscriber_id;

  get diagnostics v_n = row_count;
  update send_budget set sent = sent + v_n where day = v_day;
end $$;

-- Takes n emails from today's allowance (test sends). Returns false, taking nothing, if there isn't room.
create or replace function public.newsletter_use_budget(p_cap int, p_n int)
returns boolean language plpgsql set search_path = public as $$
declare v_day date := (now() at time zone 'Africa/Lagos')::date;
begin
  insert into send_budget (day, sent) values (v_day, 0) on conflict (day) do nothing;
  update send_budget set sent = sent + p_n where day = v_day and sent + p_n <= p_cap;
  return found;
end $$;

-- Brevo refused a batch: put the rows back in the queue and give the allowance back.
create or replace function public.newsletter_release(p_ids bigint[], p_error text)
returns void language plpgsql set search_path = public as $$
declare
  v_day date := (now() at time zone 'Africa/Lagos')::date;
  v_n   int;
begin
  update campaign_recipients set status = 'queued', sent_at = null, error = p_error
  where id = any (p_ids) and status = 'sending';
  get diagnostics v_n = row_count;
  update send_budget set sent = greatest(0, sent - v_n) where day = v_day;
end $$;

-- Brevo accepted a batch: mark each row sent with its Brevo message id (same order as the batch).
create or replace function public.newsletter_mark_sent(p_ids bigint[], p_message_ids text[])
returns void language sql set search_path = public as $$
  update campaign_recipients r
  set status = 'sent', brevo_message_id = m.message_id, error = null
  from unnest(p_ids, p_message_ids) as m(id, message_id)
  where r.id = m.id and r.status = 'sending';
$$;

revoke all on function public.newsletter_claim_batch(int, int) from public, anon, authenticated;
revoke all on function public.newsletter_mark_sent(bigint[], text[]) from public, anon, authenticated;
revoke all on function public.newsletter_use_budget(int, int) from public, anon, authenticated;
revoke all on function public.newsletter_release(bigint[], text) from public, anon, authenticated;
