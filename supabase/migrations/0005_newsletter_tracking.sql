-- JCCF FUTA website: newsletter tracking (Brevo webhooks), stats and top links. Run after 0004. Safe to run again.
--
-- Brevo posts every delivery, open, click, bounce, spam report and unsubscribe to /api/webhooks/brevo.
-- Each event is logged once in email_events, then applied to that person's campaign_recipients row.
-- Opens are estimates (Apple Mail and image proxies open emails by themselves): the dashboard calls them
-- "Estimated views". Deliveries, clicks, bounces and unsubscribes are the reliable numbers.

alter table public.email_events
  add column if not exists campaign_id  uuid references public.campaigns (id) on delete cascade,
  add column if not exists recipient_id bigint references public.campaign_recipients (id) on delete set null;
create index if not exists email_events_campaign_idx on public.email_events (campaign_id, event);

-- Two clicks on different links in the same second are two events.
alter table public.email_events drop constraint if exists email_events_brevo_message_id_event_occurred_at_key;
create unique index if not exists email_events_once_idx
  on public.email_events (brevo_message_id, event, occurred_at, (coalesce(link, '')));

-- ───────────── Apply one Brevo event (server only, secret key) ─────────────
-- Returns 'duplicate' (already logged), 'unmatched' (logged; no recipient row, e.g. a test send) or the event.
create or replace function public.newsletter_record_event(
  p_message_id text, p_email text, p_campaign uuid, p_event text, p_link text, p_reason text,
  p_at timestamptz, p_payload jsonb
) returns text language plpgsql set search_path = public as $$
declare
  v_mid  text := nullif(btrim(coalesce(p_message_id, ''), '<> '), '');
  v_id   bigint;
  v_camp uuid;
  v_sub  bigint;
  v_new  bigint;
  v_why  text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  -- Brevo's send response wraps message ids in <>; its webhooks don't. Match either.
  if v_mid is not null then
    select r.id, r.campaign_id, r.subscriber_id into v_id, v_camp, v_sub
    from campaign_recipients r where r.brevo_message_id in (v_mid, '<' || v_mid || '>') limit 1;
  end if;
  if v_id is null and p_campaign is not null and p_email is not null then
    select r.id, r.campaign_id, r.subscriber_id into v_id, v_camp, v_sub
    from campaign_recipients r where r.campaign_id = p_campaign and r.email = p_email::citext;
  end if;

  insert into email_events (brevo_message_id, email, event, link, occurred_at, payload, campaign_id, recipient_id)
  values (v_mid, p_email, p_event, nullif(p_link, ''), p_at, coalesce(p_payload, '{}'::jsonb), coalesce(v_camp, p_campaign), v_id)
  on conflict do nothing
  returning id into v_new;
  if v_new is null then return 'duplicate'; end if;
  if v_id is null then return 'unmatched'; end if;

  if p_event = 'delivered' then
    update campaign_recipients set
      delivered_at = least(coalesce(delivered_at, p_at), p_at),
      status = case when status = 'sent' then 'delivered' else status end
    where id = v_id;

  elsif p_event in ('opened', 'unique_opened', 'proxy_open', 'unique_proxy_open') then
    update campaign_recipients set
      delivered_at = coalesce(delivered_at, p_at),
      first_opened_at = least(coalesce(first_opened_at, p_at), p_at),
      -- Brevo sends unique_opened as well as opened for a first open: only 'opened' events are counted.
      open_count = open_count + case when p_event in ('opened', 'proxy_open') then 1 else 0 end,
      status = case when status in ('sent', 'delivered') then 'opened' else status end
    where id = v_id;

  elsif p_event = 'click' then
    update campaign_recipients set
      delivered_at = coalesce(delivered_at, p_at),
      first_clicked_at = least(coalesce(first_clicked_at, p_at), p_at),
      click_count = click_count + 1,
      status = case when status in ('sent', 'delivered', 'opened') then 'clicked' else status end
    where id = v_id;

  elsif p_event in ('hard_bounce', 'invalid_email') then
    update campaign_recipients set status = 'bounced', error = coalesce(v_why, replace(p_event, '_', ' '))
    where id = v_id and status not in ('complained', 'unsubscribed');
    update newsletter_subscribers set status = 'bounced' where id = v_sub and status = 'active';

  elsif p_event in ('soft_bounce', 'deferred') then
    -- Brevo keeps retrying these; only note why.
    update campaign_recipients set error = replace(p_event, '_', ' ') || coalesce(': ' || v_why, '') where id = v_id;

  elsif p_event in ('blocked', 'error') then
    update campaign_recipients set status = 'failed',
      error = case when p_event = 'blocked' then 'Brevo blocked this address' else 'Brevo error' end || coalesce(': ' || v_why, '')
    where id = v_id and status in ('sent', 'sending');

  elsif p_event = 'spam' then
    update campaign_recipients set status = 'complained' where id = v_id;
    update newsletter_subscribers set status = 'complained' where id = v_sub and status in ('active', 'unsubscribed');

  elsif p_event = 'unsubscribed' then
    update campaign_recipients set status = 'unsubscribed' where id = v_id and status <> 'complained';
    update newsletter_subscribers set status = 'unsubscribed', unsubscribed_at = coalesce(unsubscribed_at, p_at)
    where id = v_sub and status = 'active';
  end if;

  update campaign_recipients set last_event_at = greatest(coalesce(last_event_at, p_at), p_at) where id = v_id;

  -- Bounced, spam or unsubscribed: nothing else still waiting goes to them.
  if p_event in ('hard_bounce', 'invalid_email', 'spam', 'unsubscribed') and v_sub is not null then
    update campaign_recipients set status = 'cancelled', error = 'Address ' ||
      case p_event when 'spam' then 'marked an email as spam' when 'unsubscribed' then 'unsubscribed' else 'bounced' end
    where subscriber_id = v_sub and status = 'queued';
  end if;
  return p_event;
end $$;

revoke all on function public.newsletter_record_event(text, text, uuid, text, text, text, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.newsletter_record_event(text, text, uuid, text, text, text, timestamptz, jsonb) to service_role;

-- ───────────── Per-campaign numbers for the dashboard ─────────────
-- Status is where a person ended up; the timestamps say what happened on the way (a clicked email was
-- also delivered). security_invoker: RLS still applies to whoever reads the view.
drop view if exists public.campaign_stats;
create view public.campaign_stats with (security_invoker = true) as
select campaign_id,
  count(*) filter (where status in ('sent', 'delivered', 'opened', 'clicked', 'bounced', 'complained', 'unsubscribed')) as sent,
  count(*) filter (where status in ('queued', 'sending')) as waiting,
  count(*) filter (where status = 'failed') as failed,
  count(*) filter (where status = 'cancelled') as cancelled,
  count(*) filter (where delivered_at is not null) as delivered,
  count(*) filter (where first_opened_at is not null or first_clicked_at is not null) as views,
  count(*) filter (where first_clicked_at is not null) as clickers,
  coalesce(sum(click_count), 0)::bigint as clicks,
  count(*) filter (where status = 'bounced') as bounced,
  count(*) filter (where status = 'complained') as complained,
  count(*) filter (where status = 'unsubscribed') as unsubscribed
from public.campaign_recipients
group by campaign_id;

create or replace view public.campaign_links with (security_invoker = true) as
select campaign_id, link, count(*) as clicks, count(distinct email) as people
from public.email_events
where event = 'click' and campaign_id is not null and link is not null
group by campaign_id, link;

grant select on public.campaign_stats, public.campaign_links to authenticated, service_role;
grant select, insert, update, delete on public.email_events to authenticated;
grant all on public.email_events to service_role;
