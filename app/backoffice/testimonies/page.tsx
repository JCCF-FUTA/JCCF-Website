import Link from 'next/link';
import { cn } from '@/lib/cn';
import { ANONYMOUS_NAME, BODY_MAX } from '@/lib/testimonies';
import { ConfirmButton } from '../ConfirmButton';
import { fieldClass } from '../form-kit';
import { requireExecutive, when } from '../guard';
import { AdminButton, Empty, Notice, PageTitle, StatusPill } from '../ui';
import { deleteTestimony, restoreTestimony, saveTestimony, setTestimonyStatus } from './actions';

type Row = { id: string; name: string | null; is_anonymous: boolean; programme_id: string | null; programme_title: string | null; programme_other: string | null; body: string; contact: string; status: string; approved_by: string | null; approved_at: string | null; created_at: string; deleted_at: string | null; deleted_by: string | null };

const TABS = [{ key: 'pending', label: 'Waiting' }, { key: 'approved', label: 'On the site' }, { key: 'hidden', label: 'Hidden' }, { key: 'deleted', label: 'Recently deleted' }] as const;
const SAVED: Record<string, string> = {
  saved: 'Saved.', approved: 'Approved: it’s on /testimonies now.', hidden: 'Hidden: it’s off the site.', pending: 'Moved back to Waiting.',
  deleted: 'Moved to Recently deleted. It’s removed for good after 30 days unless you restore it.', restored: 'Restored.',
};

/** Testimonies: read, fix typos, approve or hide. Every executive can. The contact details stay here. */
export default async function TestimoniesAdmin({ searchParams }: { searchParams: Promise<{ tab?: string; saved?: string; error?: string }> }) {
  const { sb } = await requireExecutive();
  const sp = await searchParams;
  const tab = (TABS.find((t) => t.key === sp.tab)?.key ?? 'pending') as (typeof TABS)[number]['key'];
  const res = sb ? await sb.from('testimonies').select('id, name, is_anonymous, programme_id, programme_title, programme_other, body, contact, status, approved_by, approved_at, created_at, deleted_at, deleted_by').order('created_at', { ascending: false }).limit(500) : null;
  const rows = (res?.data ?? []) as Row[];
  const live = rows.filter((r) => !r.deleted_at);
  const lists = { pending: live.filter((r) => r.status === 'pending'), approved: live.filter((r) => r.status === 'approved'), hidden: live.filter((r) => r.status === 'hidden'), deleted: rows.filter((r) => r.deleted_at) };
  const list = lists[tab];

  return (
    <div className="flex flex-col gap-6">
      <PageTitle title="Testimonies" intro="Testimonies people send from /testimonies wait here until one of you approves them. Fix typos if you need to, but keep their words. Email addresses and phone numbers stay here: they’re never shown on the site." actions={<AdminButton href="/testimonies" variant="outlined" icon="open_in_new" external>See the public page</AdminButton>} />
      {res?.error && <Notice tone="warn" title="Not set up yet">{res.error.message}. Run <code>supabase/migrations/0016_testimonies.sql</code> in the Supabase SQL editor.</Notice>}
      {sp.error && <Notice tone="error" title="That didn’t work">{sp.error}</Notice>}
      {sp.saved && SAVED[sp.saved] && <Notice>{SAVED[sp.saved]}</Notice>}

      <nav aria-label="Testimonies" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {TABS.map((t) => (
          <Link key={t.key} href={`/backoffice/testimonies?tab=${t.key}`} aria-current={tab === t.key ? 'page' : undefined}
            className={cn('inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-label-lg font-semibold', tab === t.key ? 'bg-primary-container text-on-primary-container' : 'hover:bg-surface-container')}>
            {t.label}{lists[t.key].length ? <span className="tabular-nums text-on-surface-variant">{lists[t.key].length}</span> : null}
          </Link>
        ))}
      </nav>

      {!list.length ? <Empty>{tab === 'pending' ? 'Nothing waiting. New testimonies appear here.' : tab === 'deleted' ? 'Nothing in Recently deleted.' : 'None here.'}</Empty> : (
        <ul className="flex flex-col gap-3">
          {list.map((t) => (
            <li key={t.id} className="flex flex-col gap-3 rounded-2xl border border-outline-variant bg-surface p-4 medium:p-5">
              <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                <h2 className="text-title-md font-semibold">{t.is_anonymous ? `${ANONYMOUS_NAME} (anonymous)` : t.name}</h2>
                {tab !== 'deleted' && <StatusPill tone={t.status === 'approved' ? 'ok' : t.status === 'hidden' ? 'off' : 'warn'}>{t.status === 'approved' ? 'On the site' : t.status === 'hidden' ? 'Hidden' : 'Waiting'}</StatusPill>}
              </div>
              <p className="text-body-sm text-on-surface-variant">
                {[t.programme_title ?? (t.programme_other ? `Other: ${t.programme_other}` : 'No programme'), `sent ${when(t.created_at)}`, t.approved_at && t.status === 'approved' ? `approved by ${t.approved_by} ${when(t.approved_at)}` : null, t.deleted_at ? `moved to Recently deleted by ${t.deleted_by} ${when(t.deleted_at)}` : null].filter(Boolean).join(' · ')}
              </p>
              <p className="text-body-md"><span className="font-semibold">Contact (private):</span> {t.contact}</p>
              {tab === 'deleted' ? (
                <>
                  <p className="whitespace-pre-line text-body-md text-on-surface-variant">{t.body}</p>
                  <form action={restoreTestimony}><input type="hidden" name="id" value={t.id} /><AdminButton variant="outlined" icon="undo">Restore</AdminButton></form>
                </>
              ) : (
                <>
                  <form action={saveTestimony} className="flex flex-col gap-3">
                    <input type="hidden" name="id" value={t.id} /><input type="hidden" name="tab" value={tab} />
                    {!t.is_anonymous && <label className="flex flex-col gap-1.5"><span className="text-label-lg font-semibold">Name</span><input name="name" defaultValue={t.name ?? ''} maxLength={100} className={fieldClass} /></label>}
                    <label className="flex flex-col gap-1.5"><span className="text-label-lg font-semibold">Testimony</span><textarea name="body" rows={6} defaultValue={t.body} maxLength={BODY_MAX} className={fieldClass} /></label>
                    <div><AdminButton variant="text" icon="check">Save changes</AdminButton></div>
                  </form>
                  <div className="flex flex-wrap items-center gap-1">
                    {t.status !== 'approved' && <form action={setTestimonyStatus}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="tab" value={tab} /><input type="hidden" name="status" value="approved" /><AdminButton icon="check">Approve</AdminButton></form>}
                    {t.status !== 'hidden' && <form action={setTestimonyStatus}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="tab" value={tab} /><input type="hidden" name="status" value="hidden" /><AdminButton variant="outlined" icon="visibility">Hide</AdminButton></form>}
                    <form action={deleteTestimony}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="tab" value={tab} /><ConfirmButton question={`Move the testimony from ${t.is_anonymous ? 'an anonymous member' : t.name} to Recently deleted? It’s removed for good after 30 days.`} icon="delete">Move to Recently deleted</ConfirmButton></form>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
