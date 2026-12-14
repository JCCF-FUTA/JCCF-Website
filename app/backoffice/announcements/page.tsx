import { lagosToday } from '@/lib/newsletter/schedule';
import { ConfirmButton } from '../ConfirmButton';
import { Field, fieldClass } from '../form-kit';
import { requireExecutive } from '../guard';
import { AdminButton, Empty, Notice, PageTitle, Panel, StatusPill } from '../ui';
import { deleteAnnouncement, saveAnnouncement } from './actions';

type Row = { id: string; title: string; body: string; starts_on: string; ends_on: string; include_in_gs_email: boolean };

const day = (d: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
const SAVED: Record<string, string> = { added: 'Announcement added.', updated: 'Changes saved.', deleted: 'Announcement deleted.' };

function AnnouncementFields({ a }: { a?: Row }) {
  const today = lagosToday();
  return (
    <>
      {a && <input type="hidden" name="id" value={a.id} />}
      <Field label="Title" required><input name="title" required maxLength={120} defaultValue={a?.title} className={fieldClass} placeholder="e.g. Hymn sheets for the Love Feast" /></Field>
      <Field label="Details" hint="Up to 1,000 characters. Plain text."><textarea name="body" rows={3} maxLength={1000} defaultValue={a?.body} className={fieldClass} /></Field>
      <div className="grid gap-4 medium:grid-cols-2">
        <Field label="First day" required><input type="date" name="starts_on" required defaultValue={a?.starts_on ?? today} className={fieldClass} /></Field>
        <Field label="Last day" hint="Leave as the first day for a one-day notice."><input type="date" name="ends_on" defaultValue={a?.ends_on ?? today} className={fieldClass} /></Field>
      </div>
      <label className="flex min-h-12 items-center gap-3 text-body-lg">
        <input type="checkbox" name="include_in_gs_email" defaultChecked={a?.include_in_gs_email ?? true} className="size-5 accent-primary" />
        Put it in the Saturday email to General Secretaries
      </label>
    </>
  );
}

/** Notices with dates; the ones marked go in the Saturday email to the General Secretaries while they run. */
export default async function AnnouncementsPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const { sb } = await requireExecutive();
  const sp = await searchParams;
  const today = lagosToday();
  const res = sb ? await sb.from('announcements').select('id, title, body, starts_on, ends_on, include_in_gs_email').gte('ends_on', today).order('starts_on') : null;
  const rows = (res?.data ?? []) as Row[];

  return (
    <div className="flex flex-col gap-6">
      <PageTitle title="Announcements" intro="Short notices for the fellowships. The ones you mark go in the Saturday email to the General Secretaries, every week from the first day to the last." />
      {res?.error && <Notice tone="warn" title="Announcements couldn’t be loaded">{res.error.message}. Run <code>supabase/migrations/0012_automations.sql</code> in the Supabase SQL editor.</Notice>}
      {sp.error && <Notice tone="warn" title="Not saved">{sp.error}</Notice>}
      {sp.saved && SAVED[sp.saved] && <Notice>{SAVED[sp.saved]}</Notice>}

      <Panel title="New announcement">
        <form action={saveAnnouncement} className="flex flex-col gap-4">
          <AnnouncementFields />
          <div><AdminButton icon="add" disabled={!sb}>Add announcement</AdminButton></div>
        </form>
      </Panel>

      <h2 className="text-title-lg font-semibold">Running now and coming up</h2>
      {!rows.length ? <Empty>No announcements running or coming up.</Empty> : (
        <ul className="flex flex-col gap-3">
          {rows.map((a) => (
            <li key={a.id} className="rounded-2xl border border-outline-variant bg-surface p-5">
              <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                <h3 className="text-title-md font-semibold">{a.title}</h3>
                <StatusPill tone={a.starts_on <= today ? 'ok' : 'neutral'}>{a.starts_on <= today ? 'Running' : 'Coming up'}</StatusPill>
                {!a.include_in_gs_email && <StatusPill tone="off">Not in the GS email</StatusPill>}
              </div>
              <p className="text-body-md text-on-surface-variant">{a.starts_on === a.ends_on ? day(a.starts_on) : `${day(a.starts_on)} to ${day(a.ends_on)}`}</p>
              {a.body && <p className="mt-2 whitespace-pre-line text-body-md">{a.body}</p>}
              <details className="mt-3">
                <summary className="inline-flex h-10 cursor-pointer items-center rounded-full px-3 text-label-lg font-semibold text-primary">Edit</summary>
                <form action={saveAnnouncement} className="mt-3 flex flex-col gap-4">
                  <AnnouncementFields a={a} />
                  <div><AdminButton icon="check">Save changes</AdminButton></div>
                </form>
              </details>
              <form action={deleteAnnouncement} className="mt-1">
                <input type="hidden" name="id" value={a.id} />
                <ConfirmButton question={`Delete “${a.title}”?`} icon="delete">Delete</ConfirmButton>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
