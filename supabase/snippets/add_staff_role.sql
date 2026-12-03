-- ─────────────────────────────────────────────────────────────────────────────
-- Give an existing Supabase user a role in the JCCF FUTA backoffice (/backoffice).
--
-- Before you run this:
--   1. Migrations 0001_init.sql and 0002_newsletters.sql have been run.
--   2. The person already has an account: Supabase → Authentication → Users →
--      Add user → Create new user (their role email + a strong password, tick
--      "Auto Confirm User").
--
-- Then: replace <EMAIL> and <ROLE> below, paste into Supabase → SQL editor, Run.
--
-- Allowed roles (site_roles.role check constraint in 0001_init.sql):
--   'owner'      PRO, General Secretary. Everything, including prayer requests.
--   'admin'      Publicity Unit. Fellowships, content, newsletters, subscribers, messages.
--   'treasurer'  Payments only (read-only).
--
-- One role per person (user_id is the primary key). Running it again for the same
-- email changes their role. The optional label shows who holds the office, e.g. 'PRO 2026/27'.
-- ─────────────────────────────────────────────────────────────────────────────

insert into public.site_roles (user_id, role, label)
select id, '<ROLE>', null            -- or a label such as 'PRO 2026/27'
from auth.users
where email = lower('<EMAIL>')
on conflict (user_id) do update set role = excluded.role, label = excluded.label;
-- "INSERT 0 0" means no user has that email: check the spelling, or create the user first.

-- Check it worked: should list the person with their role.
-- select u.email, r.role, r.label, r.created_at
-- from public.site_roles r join auth.users u on u.id = r.user_id
-- order by r.role, u.email;

-- Remove someone's access at handover (their login stays, but /backoffice shows nothing):
-- delete from public.site_roles
-- where user_id = (select id from auth.users where email = lower('<EMAIL>'));
