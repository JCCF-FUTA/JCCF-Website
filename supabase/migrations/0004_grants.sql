-- JCCF FUTA website: table access for the API roles. Run after 0003. Safe to run again.
--
-- Why: newer Supabase projects don't grant new tables to the API roles automatically ("permission
-- denied for table campaigns"). A GRANT only lets a role reach the table at all. Row-level security
-- still decides which rows it sees, and every table below has RLS on with executives-only policies,
-- so `authenticated` (anyone signed in) still gets nothing unless public.is_executive() is true.
-- `anon` gets nothing: public forms go through the server, which uses the secret key (service_role).

do $$
declare
  t text;
  -- Tables the backoffice reads and writes through RLS.
  rls_tables text[] := array[
    'newsletter_subscribers', 'prayer_requests', 'contact_messages', 'payments',
    'audiences', 'audience_members', 'campaigns', 'campaign_recipients', 'email_events', 'send_budget'
  ];
begin
  foreach t in array rls_tables loop
    if to_regclass('public.' || t) is not null then
      execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
      execute format('grant all on table public.%I to service_role', t);
    end if;
  end loop;
  -- The executives list: server only (new-message alerts, test sends). No policies, so no API access.
  execute 'grant select on table public.executives to service_role';
  if to_regclass('public.campaign_stats') is not null then
    execute 'grant select on public.campaign_stats to authenticated, service_role';
  end if;
end $$;

grant usage on all sequences in schema public to authenticated, service_role;

-- Queue functions: the server (service_role) only.
do $$
declare f text;
begin
  foreach f in array array[
    'public.newsletter_claim_batch(int, int)', 'public.newsletter_mark_sent(bigint[], text[])',
    'public.newsletter_use_budget(int, int)', 'public.newsletter_release(bigint[], text)'
  ] loop
    if to_regprocedure(f) is not null then execute format('grant execute on function %s to service_role', f); end if;
  end loop;
end $$;
