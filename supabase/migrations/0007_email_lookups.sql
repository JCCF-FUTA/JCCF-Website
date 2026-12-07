-- JCCF FUTA website: look-ups by email address through functions. Run after 0006. Safe to run again.
--
-- Why: supabase-js puts filters such as .eq('email', …) or .in('email', …) in the request URL's query
-- string, and Supabase keeps request URLs in its API logs. Called with supabase.rpc(), these functions
-- get their arguments in the POST body instead, so no email address appears in a REST URL. Lists of
-- addresses are passed as one text[] argument, which also avoids URL length limits on big sends.
--
-- This only adds functions. No table is created, changed or dropped.
--
-- Every function runs with search_path = public and as SECURITY INVOKER: it runs as whoever calls it,
-- so row-level security still decides what an executive's signed-in session can read or change. The
-- server's secret key (service_role) bypasses RLS already, so the server-only functions below don't need
-- SECURITY DEFINER either. Instead, nobody but service_role may execute them.

-- ───────────── Called from an executive's signed-in session (and by the server) ─────────────

-- Subscriber rows for a list of addresses (any case). Status checks before a send, imports, list pages.
create or replace function public.newsletter_subscribers_by_email(p_emails text[])
returns setof public.newsletter_subscribers
language sql stable security invoker set search_path = public as $$
  select * from public.newsletter_subscribers where email = any (p_emails::citext[]);
$$;

-- The Subscribers page search box: part of an address or a name.
create or replace function public.newsletter_subscribers_search(p_q text)
returns setof public.newsletter_subscribers
language sql stable security invoker set search_path = public as $$
  select * from public.newsletter_subscribers
  where email::text ilike '%' || p_q || '%' or name ilike '%' || p_q || '%';
$$;

-- Email-list entries for these addresses, on one list or (p_audience_id null) on any list.
create or replace function public.audience_members_by_email(p_emails text[], p_audience_id uuid default null)
returns setof public.audience_members
language sql stable security invoker set search_path = public as $$
  select * from public.audience_members
  where email = any (p_emails::citext[]) and (p_audience_id is null or audience_id = p_audience_id);
$$;

-- An email list's search box.
create or replace function public.audience_members_search(p_audience_id uuid, p_q text)
returns setof public.audience_members
language sql stable security invoker set search_path = public as $$
  select * from public.audience_members
  where audience_id = p_audience_id and (email::text ilike '%' || p_q || '%' or name ilike '%' || p_q || '%');
$$;

-- Take addresses off one email list. Returns how many entries were removed.
create or replace function public.audience_members_remove(p_audience_id uuid, p_emails text[])
returns integer
language sql volatile security invoker set search_path = public as $$
  with gone as (
    delete from public.audience_members where audience_id = p_audience_id and email = any (p_emails::citext[]) returning 1
  )
  select count(*)::int from gone;
$$;

-- Everything one address was sent, with the campaign's subject: a person's email history.
create or replace function public.newsletter_history(p_email text)
returns table (
  id bigint, campaign_id uuid, status text, queued_at timestamptz, sent_at timestamptz, delivered_at timestamptz,
  first_opened_at timestamptz, open_count int, first_clicked_at timestamptz, click_count int, error text,
  subject text, template text
)
language sql stable security invoker set search_path = public as $$
  select r.id, r.campaign_id, r.status, r.queued_at, r.sent_at, r.delivered_at,
         r.first_opened_at, r.open_count, r.first_clicked_at, r.click_count, r.error,
         c.subject, c.template
  from public.campaign_recipients r
  join public.campaigns c on c.id = r.campaign_id
  where r.email = p_email::citext;
$$;

-- A sent campaign's recipient search box.
create or replace function public.campaign_recipients_search(p_campaign_id uuid, p_q text)
returns setof public.campaign_recipients
language sql stable security invoker set search_path = public as $$
  select * from public.campaign_recipients
  where campaign_id = p_campaign_id and (email::text ilike '%' || p_q || '%' or name ilike '%' || p_q || '%');
$$;

-- Brevo events (opens, clicks…) for one address.
create or replace function public.email_events_by_email(p_email text)
returns setof public.email_events
language sql stable security invoker set search_path = public as $$
  select * from public.email_events where email = p_email::citext;
$$;

-- An executive marks a subscriber unsubscribed: the contact with the same address is marked too.
create or replace function public.contacts_mark_unsubscribed_for_subscriber(p_subscriber_id bigint)
returns void
language sql volatile security invoker set search_path = public as $$
  update public.contacts c set unsubscribed_at = now()
  from public.newsletter_subscribers s
  where s.id = p_subscriber_id and c.email = s.email and c.unsubscribed_at is null;
$$;

-- ───────────── Server only (the secret key): sign-up, unsubscribe links, Brevo ─────────────

-- The website sign-up form, for an address already known: someone who unsubscribed, or who was only
-- sent a letter, joins the newsletter. Bounced or spam-marked addresses stay as they are.
-- Returns true when they joined.
create or replace function public.newsletter_rejoin(p_email text)
returns boolean
language sql volatile security invoker set search_path = public as $$
  with joined as (
    update public.newsletter_subscribers
    set status = 'active', on_newsletter = true, unsubscribed_at = null, consent_at = now()
    where email = p_email::citext
      and (status = 'unsubscribed' or (status = 'active' and on_newsletter = false))
    returning 1
  )
  select exists (select 1 from joined);
$$;

-- A sign-up was copied to the Brevo list.
create or replace function public.newsletter_mark_brevo_synced(p_email text)
returns void
language sql volatile security invoker set search_path = public as $$
  update public.newsletter_subscribers set brevo_synced_at = now() where email = p_email::citext;
$$;

-- Unsubscribe link, Brevo's unsubscribe webhook: the contact lists stop emailing this address.
create or replace function public.contacts_mark_unsubscribed(p_email text)
returns void
language sql volatile security invoker set search_path = public as $$
  update public.contacts set unsubscribed_at = now() where email = p_email::citext and unsubscribed_at is null;
$$;

-- Website sign-up, "Subscribe again": the contact lists may email this address again.
create or replace function public.contacts_clear_unsubscribed(p_email text)
returns void
language sql volatile security invoker set search_path = public as $$
  update public.contacts set unsubscribed_at = null where email = p_email::citext and unsubscribed_at is not null;
$$;

-- ───────────── Who may run them ─────────────
do $$
declare f text;
begin
  foreach f in array array[
    'public.newsletter_subscribers_by_email(text[])',
    'public.newsletter_subscribers_search(text)',
    'public.audience_members_by_email(text[], uuid)',
    'public.audience_members_search(uuid, text)',
    'public.audience_members_remove(uuid, text[])',
    'public.newsletter_history(text)',
    'public.campaign_recipients_search(uuid, text)',
    'public.email_events_by_email(text)',
    'public.contacts_mark_unsubscribed_for_subscriber(bigint)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;

  foreach f in array array[
    'public.newsletter_rejoin(text)',
    'public.newsletter_mark_brevo_synced(text)',
    'public.contacts_mark_unsubscribed(text)',
    'public.contacts_clear_unsubscribed(text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- Let the API see the new functions straight away.
notify pgrst, 'reload schema';
