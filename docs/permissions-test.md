# Permissions test: a non-admin executive

A manual check that an executive who is **not** an admin can do their everyday work, and is stopped
by the server (not just by hidden buttons) from the admin-only parts. Run it after migration 0019 is
in, and again after any change to `app/backoffice/guard.ts`, `lib/admin/permissions.ts` or the
`executives` policies.

Takes about 15 minutes.

## What you need

- One admin account (an email in `public.executives` with `is_admin = true`).
- One test Google account that is **not** an admin. Add it in the Supabase SQL editor:

  ```sql
  insert into public.executives (email, name) values ('test-account@example.com', 'Permissions test');
  ```

- Two browsers, or one normal window and one private window, so both accounts are signed in at once.

## 1. Signing in

| Step | Expected |
| --- | --- |
| Sign in at `/backoffice/login` with the test account | Home opens, with the greeting and Needs you |
| Sign in with a Google account that is not in `executives` | “Not on the list” page; no back office |

## 2. Everyday work (should all work)

| Step | Expected |
| --- | --- |
| Open Inbox, read a contact message | Opens |
| Content → Programmes & sermons → open a programme, change the summary, save | Saved |
| Content → Opportunities → edit one, save | Saved |
| Messages → New message, type a subject, wait 5 seconds | “Saved” appears; the address changes to `/backoffice/newsletters/<id>` |
| Delete that draft from the ⋯ menu | It goes to Recently deleted; Restore brings it back |
| People → Subscribers → ⋯ → Delete on a test subscriber | Confirm names the email; it moves to Recently deleted |
| Settings → New generation → tick a step | “Done by Permissions test · {date}”; a line in Settings → History |
| Home → Live switch → We’re live now, then End live banner | Works; both show in History |

## 3. Admin-only parts (should all be refused)

Type each address straight into the address bar while signed in as the test account.

| Address or action | Expected |
| --- | --- |
| `/backoffice/settings/system` | Sent back to Settings with “Only an admin can do that.” |
| `/backoffice/settings/programme-types` | Same |
| `/backoffice/settings/units` | Same |
| `/backoffice/leaders` (Advisers & patrons) | Same |
| `/backoffice/settings/programme-types/export` | 403 |
| Settings page | No “Advanced” or “System” sections |
| Settings → New generation → step 8 | No list of accounts to remove; the step says admins only |
| Settings → New generation → Undo on a done step | No Undo button. (If forced with a saved form, the database refuses it.) |

### The database refuses it too

The policies from migration 0019 stop a non-admin even if a page let them through. After section 3,
check in the SQL editor that nothing changed:

```sql
select email, is_admin, removed_at from public.executives order by email;
select step_key, undone_at from public.generation_handover_steps order by done_at desc limit 5;
```

## 4. Removing access (as the admin)

| Step | Expected |
| --- | --- |
| Admin: Settings → New generation → step 8 → tick the test account → Remove access | Done; a line in History |
| Test account: reload any back office page | Signed out to “Not on the list” |
| Admin: try to remove your own access | Not offered |
| Admin: Restore access for the test account | It can sign in again |

## 5. Clean up

```sql
update public.executives set removed_at = now(), removed_by = 'permissions test done'
where email = 'test-account@example.com';
```

Nothing is deleted: the row stays, with `removed_at` set.

## Record the result

Write the date, who ran it and anything that failed in the handover notes (SETUP.md, “Handover”).
