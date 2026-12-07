-- Check after running 0006_contacts.sql. Paste into Supabase → SQL editor → Run. Changes nothing.
--
-- Every row should read: rls_on = true, anon_* = false, policies = 1.
-- (The live check from outside, with the website's public key, is `npm run check:contacts-rls`.)
select
  t                                                            as "table",
  c.relrowsecurity                                             as rls_on,
  has_table_privilege('anon', c.oid, 'select')                 as anon_select,
  has_table_privilege('anon', c.oid, 'insert')                 as anon_insert,
  has_table_privilege('anon', c.oid, 'update')                 as anon_update,
  has_table_privilege('anon', c.oid, 'delete')                 as anon_delete,
  (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = t) as policies
from unnest(array['contacts', 'contact_lists', 'contact_list_members', 'import_batches']) as t
join pg_class c on c.oid = ('public.' || t)::regclass;

-- And as the anon role itself: each count must fail with "permission denied".
-- Uncomment one line at a time (the first error stops the editor):
-- begin; set local role anon; select count(*) from public.contacts; rollback;
-- begin; set local role anon; select count(*) from public.contact_list_members; rollback;
-- begin; set local role anon; select count(*) from public.import_batches; rollback;
