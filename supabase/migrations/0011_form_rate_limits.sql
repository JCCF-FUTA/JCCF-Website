-- JCCF FUTA website: per-connection limit for the public forms (contact, prayer, newsletter sign-up).
-- At most 5 submissions from one connection in 10 minutes, per form (lib/rate-limit.ts).
-- Only a keyed hash of the connection is stored, never an IP address, and nothing older than a day is kept.
-- Non-destructive and safe to run again.

create table if not exists public.form_rate_hits (
  id       bigint generated always as identity primary key,
  bucket   text not null check (char_length(bucket) between 1 and 40),
  key_hash text not null check (char_length(key_hash) = 64),
  at       timestamptz not null default now()
);
create index if not exists form_rate_hits_key_idx on public.form_rate_hits (bucket, key_hash, at desc);
create index if not exists form_rate_hits_at_idx on public.form_rate_hits (at);

alter table public.form_rate_hits enable row level security;
revoke all on table public.form_rate_hits from public, anon, authenticated;
grant all on table public.form_rate_hits to service_role;

-- Counts this submission and says whether it may go ahead (true) or is over the limit (false).
create or replace function public.form_rate_hit(p_bucket text, p_key text, p_max int, p_seconds int) returns boolean
language plpgsql security invoker set search_path = public as $$
declare n int;
begin
  -- Two submissions at the same moment from the same connection are counted one after the other.
  perform pg_advisory_xact_lock(hashtext(p_bucket || '|' || p_key));
  delete from form_rate_hits where at < now() - interval '1 day';
  select count(*) into n from form_rate_hits
   where bucket = p_bucket and key_hash = p_key and at > now() - make_interval(secs => p_seconds);
  if n >= p_max then
    return false;
  end if;
  insert into form_rate_hits (bucket, key_hash) values (p_bucket, p_key);
  return true;
end $$;

revoke all on function public.form_rate_hit(text, text, int, int) from public, anon, authenticated;
grant execute on function public.form_rate_hit(text, text, int, int) to service_role;
