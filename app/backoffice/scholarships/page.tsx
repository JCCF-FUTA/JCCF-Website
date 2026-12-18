import Link from 'next/link';
import { lagosDayOf } from '@/lib/automations/dates';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import { FIELDS } from '@/lib/scholarships/admin';
import { TYPE_LABEL, type OpportunityType } from '@/lib/scholarships/filter';
import { openingLabel } from '@/lib/scholarships/watchlist';
import { ConfirmButton } from '../ConfirmButton';
import { Field, fieldClass } from '../form-kit';
import { requireExecutive } from '../guard';
import { AdminButton, Empty, Notice, PageTitle, Panel, StatusPill } from '../ui';
import { bulkReject, setWatch, applyFoundDeadline, importOpportunities, deleteSource, deleteWatch, expireOpportunity, importSources, importWatchlist, rejectOpportunity, removeOpportunity, saveSource, saveStarterPdf, saveWatch, setSourceActive } from './actions';
import { OpportunityForm, type OpportunityValues } from './OpportunityForm';
import { TestSource } from './TestSource';

type Opp = {
  id: string; type: OpportunityType; title: string; sponsor: string | null; levels: string[]; fields: string | null; min_cgpa: string | null; amount: string | null;
  opens_on: string | null; deadline: string | null; rolling: boolean; official_url: string | null; found_at_url: string | null; summary: string | null;
  eligibility_notes: string | null; excerpt: string | null; dates_found: string | null; status: string; reject_reason: string | null; watchlist_id: string | null;
  source_id: string | null; found_at: string; approved_by: string | null; approved_at: string | null;
  // Migration 0015 (the seed import and the watcher); missing before it's run.
  reference_link?: string | null; usual_window?: string | null; field_of_study?: string | null; open_to_futa?: string | null; checked_note?: string | null;
  watch_enabled?: boolean; watch_url?: string | null; last_checked_at?: string | null; last_signal?: string | null; last_signal_detail?: string | null; fail_count?: number;
};
type Src = { id: string; name: string; url: string; kind: 'rss' | 'page'; active: boolean; check_every_days: number; last_checked_at: string | null; last_result: string | null; notes: string | null };
type Watch = { id: string; name: string; aliases: string[]; fields: string | null; levels: string[]; min_cgpa: string | null; usual_opening: string | null; opening_months: number[]; amount: string | null; other_requirements: string | null; official_url: string | null; source: string | null };

const TABS = [
  { key: 'review', label: 'To review' }, { key: 'all', label: 'All opportunities' }, { key: 'live', label: 'Live' }, { key: 'expired', label: 'Expired' },
  { key: 'add', label: 'Add manually' }, { key: 'sources', label: 'Sources' }, { key: 'watchlist', label: 'Watchlist' },
] as const;
const SAVED: Record<string, string> = {
  'deadline-used': 'Deadline changed to the date the watcher found.', 'opps-imported': 'Opportunities file imported. New ones are drafts: nothing went live.', 'watch-saved': 'Watching saved. It’s checked in the next morning run.',
  approved: 'Saved. It’s live on /scholarships.', added: 'Added. It’s live on /scholarships.', rejected: 'Rejected.', expired: 'Marked as expired: it’s off the site.',
  removed: 'Removed.', 'source-added': 'Source added. It’s checked in the next morning run.', 'source-updated': 'Source saved.', 'source-on': 'Source switched on.',
  'source-off': 'Source switched off: it won’t be checked.', 'source-deleted': 'Source deleted.', 'watch-added': 'Added to the watchlist.', 'watch-updated': 'Watchlist saved.',
  'watch-deleted': 'Deleted from the watchlist.', imported: 'Imported.', pdf: 'Starter list saved: the card shows on /scholarships.', 'pdf-removed': 'Starter list taken off: the card is hidden.',
};

const day = (d: string | null) => (d ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${String(d).slice(0, 10)}T00:00:00Z`)) : '');
const when = (iso: string | null) => (iso ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) : 'never');
const d10 = (v: string | null) => (v ? String(v).slice(0, 10) : '');
const EXT = { target: '_blank', rel: 'noopener nofollow noreferrer' } as const;

const blank: OpportunityValues = { type: 'scholarship', title: '', sponsor: '', official_url: '', found_at_url: '', deadline: '', rolling: false, opens_on: '', levels: [], fields: '', min_cgpa: '', amount: '', summary: '', eligibility_notes: '' };
const valuesOf = (o: Opp): OpportunityValues => ({
  id: o.id, type: o.type, title: o.title, sponsor: o.sponsor ?? '', official_url: o.official_url ?? '', found_at_url: o.found_at_url ?? '', deadline: d10(o.deadline), rolling: o.rolling,
  opens_on: d10(o.opens_on), levels: o.levels ?? [], fields: o.fields ?? '', min_cgpa: o.min_cgpa ?? '', amount: o.amount ?? '', summary: o.summary ?? '', eligibility_notes: o.eligibility_notes ?? '',
});

/** Scholarships and internships: review what the daily job found, keep the live list, and manage sources and the watchlist. */
export default async function ScholarshipsAdmin({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { sb } = await requireExecutive();
  const sp = await searchParams;
  const tab = (TABS.find((t) => t.key === sp.tab)?.key ?? (sp.tab === 'edit' ? 'add' : 'review')) as (typeof TABS)[number]['key'];
  const today = lagosDayOf();

  const BASE = 'id, type, title, sponsor, levels, fields, min_cgpa, amount, opens_on, deadline, rolling, official_url, found_at_url, summary, eligibility_notes, excerpt, dates_found, status, reject_reason, watchlist_id, source_id, found_at, approved_by, approved_at';
  const WATCHED = ', reference_link, usual_window, field_of_study, open_to_futa, checked_note, watch_enabled, watch_url, last_checked_at, last_signal, last_signal_detail, fail_count';
  const readOpps = (cols: string) => sb!.from('opportunities').select(cols).in('status', ['suggested', 'approved', 'expired']).order('found_at', { ascending: false }).limit(1000);
  const [oppFull, srcRes, watchRes, setRes] = sb ? await Promise.all([
    readOpps(BASE + WATCHED),
    sb.from('scholarship_sources').select('id, name, url, kind, active, check_every_days, last_checked_at, last_result, notes').order('name'),
    sb.from('scholarship_watchlist').select('id, name, aliases, fields, levels, min_cgpa, usual_opening, opening_months, amount, other_requirements, official_url, source').order('name'),
    sb.from('scholarship_settings').select('starter_pdf_url').eq('id', true).maybeSingle(),
  ]) : [null, null, null, null];
  // Before migration 0015 the watcher's columns don't exist: read without them.
  const watchReady = !!oppFull && !oppFull.error;
  const oppRes = oppFull && oppFull.error ? await readOpps(BASE) : oppFull;
  // The latest deadline the watcher saw on each page (a suggestion: never copied over by itself).
  const checksRes = sb && watchReady ? await sb.from('opportunity_checks').select('opportunity_id, deadline_found, checked_at').not('deadline_found', 'is', null).order('checked_at', { ascending: false }).limit(1000) : null;
  const foundDeadline = new Map<string, string>();
  for (const c of (checksRes?.data ?? []) as { opportunity_id: string; deadline_found: string }[]) if (!foundDeadline.has(c.opportunity_id)) foundDeadline.set(c.opportunity_id, d10(c.deadline_found));
  const opps = (oppRes?.data ?? []) as unknown as Opp[];
  const sources = (srcRes?.data ?? []) as Src[];
  const watch = (watchRes?.data ?? []) as Watch[];
  const starter = (setRes?.data as { starter_pdf_url?: string | null } | null)?.starter_pdf_url ?? null;
  const sourceName = new Map(sources.map((s) => [s.id, s.name]));
  const watchName = new Map(watch.map((w) => [w.id, w.name]));

  // To review: what the daily job found on the sources. Imported drafts are under All opportunities.
  const review = opps.filter((o) => o.status === 'suggested' && o.found_at_url).sort((a, b) => Number(!a.watchlist_id) - Number(!b.watchlist_id) || b.found_at.localeCompare(a.found_at));
  const live = opps.filter((o) => o.status === 'approved' && (!o.deadline || d10(o.deadline) >= today)).sort((a, b) => (d10(a.deadline) || '9999').localeCompare(d10(b.deadline) || '9999'));
  const expired = opps.filter((o) => o.status === 'expired' || (o.status === 'approved' && o.deadline && d10(o.deadline) < today));
  const all = filterAll(opps, sp, today);
  const drafts = opps.filter((o) => o.status === 'suggested' && !o.found_at_url).length;
  const counts: Record<string, number> = { review: review.length, all: opps.length, live: live.length, expired: expired.length, sources: sources.length, watchlist: watch.length };

  // The approve / add form: from a suggestion (?from=), a live item (?tab=edit&id=), or a watchlist entry (?watch=).
  const editing = sp.tab === 'edit' ? opps.find((o) => o.id === sp.id) : undefined;
  const from = sp.from ? opps.find((o) => o.id === sp.from && o.status === 'suggested') : undefined;
  const w = sp.watch ? watch.find((x) => x.id === sp.watch) : undefined;
  const initial: OpportunityValues = editing ? valuesOf(editing)
    : from ? { ...valuesOf(from), found_at_url: from.found_at_url ?? from.reference_link ?? '', ...(from.watchlist_id ? { watchlist_id: from.watchlist_id } : {}) }
    : w ? { ...blank, title: w.name, official_url: w.official_url ?? '', levels: w.levels, fields: /stem/i.test(w.fields ?? '') && !/all/i.test(w.fields ?? '') ? 'stem' : /all/i.test(w.fields ?? '') ? 'all' : '', min_cgpa: w.min_cgpa ?? '', amount: w.amount ?? '', eligibility_notes: w.other_requirements ?? '', watchlist_id: w.id }
    : blank;
  const missing = [oppRes, srcRes, watchRes].find((r) => r?.error)?.error?.message;

  return (
    <div className="flex flex-col gap-6">
      <PageTitle
        title="Scholarships"
        intro="Scholarships, internships, fellowships and grants for FUTA students. Each morning the daily job checks your sources and suggests new ones here. Nothing appears on /scholarships until you approve it with the sponsor’s own link and a summary in your own words."
        actions={<AdminButton href="/scholarships" variant="outlined" icon="open_in_new" external>See the public page</AdminButton>}
      />
      {missing && <Notice tone="warn" title="Not set up yet">{missing}. Run <code>supabase/migrations/0014_scholarships.sql</code> in the Supabase SQL editor.</Notice>}
      {sp.error && <Notice tone="error" title="That didn’t work">{sp.error}</Notice>}
      {sp.saved && SAVED[sp.saved] && (
        <Notice>{SAVED[sp.saved]}{sp.n ? ` (${sp.n})` : ''}{sp.added || sp.updated ? ` ${sp.added ?? 0} added, ${sp.updated ?? 0} updated.` : ''}{sp.note ? ` Note: ${sp.note}` : ''}</Notice>
      )}

      <nav aria-label="Scholarships" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {TABS.map((t) => (
          <Link key={t.key} href={`/backoffice/scholarships?tab=${t.key}`} aria-current={tab === t.key ? 'page' : undefined}
            className={cn('inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-label-lg font-semibold', tab === t.key ? 'bg-primary-container text-on-primary-container' : 'hover:bg-surface-container')}>
            {t.label}{counts[t.key] ? <span className="tabular-nums text-on-surface-variant">{counts[t.key]}</span> : null}
          </Link>
        ))}
      </nav>

      {tab === 'review' && (
        !review.length ? <Empty>Nothing to review. New suggestions appear here after the morning run, newest first; watchlist matches at the top.</Empty> : (
          <>
            <form id="bulk" action={bulkReject} className="flex flex-col gap-3 rounded-2xl bg-surface-container-low p-4 medium:flex-row medium:items-end">
              <Field label="Reject the ticked ones" hint="Optional reason, for the other executives."><input name="reason" maxLength={300} className={fieldClass} placeholder="e.g. Not for undergraduates" /></Field>
              <ConfirmButton question="Reject every ticked suggestion?" icon="block">Reject ticked</ConfirmButton>
            </form>
            <ul className="flex flex-col gap-3">
              {review.map((o) => (
                <li key={o.id} className="flex gap-3 rounded-2xl border border-outline-variant bg-surface p-4 medium:p-5">
                  <input type="checkbox" form="bulk" name="ids" value={o.id} aria-label={`Tick “${o.title}”`} className="mt-1 size-5 shrink-0 accent-primary" />
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                      <h2 className="min-w-0 break-words text-title-md font-semibold">{o.title}</h2>
                      {o.watchlist_id && <StatusPill tone="warn">Watchlist: {watchName.get(o.watchlist_id) ?? 'match'}</StatusPill>}
                    </div>
                    <p className="text-body-sm text-on-surface-variant">Found {when(o.found_at)} · {o.source_id ? sourceName.get(o.source_id) ?? 'a source' : 'added by hand'} · looks like a {TYPE_LABEL[o.type].toLowerCase()}{o.dates_found ? ` · dates seen: ${o.dates_found}` : ''}</p>
                    {o.excerpt && <p className="text-body-md text-on-surface-variant">“{o.excerpt}”</p>}
                    <div className="flex flex-wrap items-center gap-1">
                      <AdminButton href={`/backoffice/scholarships?tab=add&from=${o.id}`} icon="check">Approve</AdminButton>
                      {o.found_at_url && <a href={o.found_at_url} {...EXT} className="state-layer inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-label-lg font-semibold text-primary"><Icon name="open_in_new" size={20} />Open source</a>}
                      <details>
                        <summary className="inline-flex h-10 cursor-pointer items-center rounded-full px-3 text-label-lg font-semibold text-primary">Reject</summary>
                        <form action={rejectOpportunity} className="mt-2 flex flex-col gap-2 medium:flex-row medium:items-end">
                          <input type="hidden" name="id" value={o.id} />
                          <Field label="Reason (optional)"><input name="reason" maxLength={300} className={fieldClass} /></Field>
                          <AdminButton variant="outlined" icon="block">Reject it</AdminButton>
                        </form>
                      </details>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )
      )}

      {tab === 'all' && (
        <>
          <form method="get" action="/backoffice/scholarships" aria-label="Filter opportunities" className="flex flex-col gap-3 rounded-2xl bg-surface-container-low p-4">
            <input type="hidden" name="tab" value="all" />
            <div className="grid gap-3 medium:grid-cols-4">
              <Field label="Type">
                <select name="type" defaultValue={sp.type ?? ''} className={fieldClass}><option value="">All types</option>{(['scholarship', 'internship', 'fellowship', 'grant'] as const).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select>
              </Field>
              <Field label="Status">
                <select name="status" defaultValue={sp.status ?? ''} className={fieldClass}><option value="">Any status</option><option value="draft">Draft (not published)</option><option value="published">Published</option><option value="expired">Expired</option></select>
              </Field>
              <Field label="Open to FUTA">
                <select name="futa" defaultValue={sp.futa ?? ''} className={fieldClass}><option value="">Any</option><option value="Yes">Yes</option><option value="Maybe">Maybe</option><option value="No">No (reference only)</option></select>
              </Field>
              <label className="flex min-h-12 items-center gap-3 self-end pb-1 text-body-lg">
                <input type="checkbox" name="link" value="missing" defaultChecked={sp.link === 'missing'} className="size-5 accent-primary" /> Needs a link
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <AdminButton icon="filter_list" variant="outlined">Show</AdminButton>
              <Link href="/backoffice/scholarships?tab=all" className="inline-flex h-10 items-center px-3 text-label-lg font-semibold text-primary underline">Clear</Link>
              <span className="text-body-md text-on-surface-variant">{all.length} of {opps.length}{drafts ? ` · ${drafts} imported drafts` : ''}</span>
            </div>
          </form>
          {!watchReady && <Notice tone="warn" title="The watcher isn’t set up yet">Run <code>supabase/migrations/0015_opportunity_watch.sql</code> in the Supabase SQL editor, then import the opportunities file below.</Notice>}
          <details className="rounded-2xl border border-outline-variant bg-surface p-4" open={!opps.length}>
            <summary className="cursor-pointer text-title-sm font-semibold">Import opportunities (CSV)</summary>
            <p className="mt-2 text-body-md text-on-surface-variant">
              The opportunities file, with the columns type, title, sponsor, official_link, reference_link, deadline, rolling, opens_on, usual_window, levels, field_of_study, min_cgpa, amount, summary, eligibility_notes, open_to_futa, status_15_dec_2026, checked.
              Everything new goes in as a draft. Rows already here are matched by type and title, so importing the same file again changes nothing; published ones are never touched.
            </p>
            <form action={importOpportunities} className="mt-3 flex flex-col gap-3 medium:flex-row medium:items-end">
              <Field label="CSV file"><input type="file" name="file" accept=".csv,text/csv" required className={fieldClass} /></Field>
              <AdminButton icon="upload" variant="outlined" disabled={!watchReady}>Import</AdminButton>
            </form>
          </details>
          {!all.length ? <Empty>Nothing matches. Clear the filters, or import the seed file.</Empty> : (
            <div className="overflow-x-auto rounded-2xl border border-outline-variant bg-surface">
              <table className="w-full min-w-[60rem] text-left text-body-md">
                <thead><tr className="border-b border-outline-variant text-on-surface-variant">
                  {['Opportunity', 'Status', 'FUTA', 'Watcher', 'Deadline', 'Checked', ''].map((h) => <th key={h} className="p-3 text-label-lg font-semibold whitespace-nowrap">{h}</th>)}
                </tr></thead>
                <tbody>
                  {all.map((o) => {
                    const found = foundDeadline.get(o.id);
                    const suggest = found && found !== d10(o.deadline) && found >= today ? found : null;
                    const st = statusOf(o, today);
                    return (
                      <tr key={o.id} id={`opp-${o.id}`} className={cn('border-b border-outline-variant align-top last:border-0', sp.open === o.id && 'bg-primary-container/40')}>
                        <td className="max-w-80 p-3">
                          <p className="font-semibold break-words">{o.title}</p>
                          <p className="text-body-sm text-on-surface-variant">{[TYPE_LABEL[o.type], o.sponsor, o.usual_window ? `usually ${o.usual_window}` : null].filter(Boolean).join(' · ')}</p>
                          {o.official_url ? <a href={o.official_url} {...EXT} className="text-body-sm break-all text-primary underline">{o.official_url}</a> : <p className="text-body-sm font-semibold text-error">Needs a link</p>}
                        </td>
                        <td className="p-3"><StatusPill tone={st === 'Published' ? 'ok' : st === 'Expired' ? 'off' : 'neutral'}>{st}</StatusPill></td>
                        <td className="p-3 whitespace-nowrap">{o.open_to_futa ?? '–'}</td>
                        <td className="max-w-64 p-3"><WatchBadge o={o} /></td>
                        <td className="p-3 whitespace-nowrap">
                          {o.rolling ? 'Rolling' : o.deadline ? day(o.deadline) : '–'}
                          {suggest && (
                            <form action={applyFoundDeadline} className="mt-1 flex flex-col items-start gap-1">
                              <input type="hidden" name="id" value={o.id} /><input type="hidden" name="date" value={suggest} />
                              <span className="text-body-sm text-on-surface-variant">Seen on the page: {day(suggest)}</span>
                              <AdminButton variant="text" icon="event">Use this date</AdminButton>
                            </form>
                          )}
                        </td>
                        <td className="max-w-56 p-3 text-body-sm text-on-surface-variant">{o.checked_note ?? '–'}</td>
                        <td className="p-3">
                          <div className="flex flex-col items-start gap-1">
                            {o.status === 'suggested'
                              ? <AdminButton href={`/backoffice/scholarships?tab=add&from=${o.id}`} icon="check" variant="outlined">Publish</AdminButton>
                              : <AdminButton href={`/backoffice/scholarships?tab=edit&id=${o.id}`} icon="edit" variant="outlined">Edit</AdminButton>}
                            {watchReady && (
                              <details>
                                <summary className="inline-flex h-10 cursor-pointer items-center rounded-full px-3 text-label-lg font-semibold text-primary">Watching</summary>
                                <form action={setWatch} className="mt-2 flex w-72 flex-col gap-2">
                                  <input type="hidden" name="id" value={o.id} />
                                  <Field label="Page to watch" hint="The sponsor’s page about this programme works best (a home page says little).">
                                    <input name="watch_url" type="url" defaultValue={o.watch_url ?? o.official_url ?? ''} placeholder="https://" className={fieldClass} />
                                  </Field>
                                  <label className="flex min-h-12 items-center gap-3"><input type="checkbox" name="watch_enabled" defaultChecked={o.watch_enabled !== false} className="size-5 accent-primary" /> Check it automatically</label>
                                  <AdminButton icon="check">Save</AdminButton>
                                </form>
                              </details>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {(tab === 'live' || tab === 'expired') && (() => {
        const list = tab === 'live' ? live : expired;
        if (!list.length) return <Empty>{tab === 'live' ? 'Nothing live. Approve a suggestion or add one by hand.' : 'Nothing has expired yet. Items expire by themselves the day after their deadline.'}</Empty>;
        return (
          <ul className="flex flex-col gap-3">
            {list.map((o) => {
              const left = o.deadline ? Math.round((Date.parse(`${d10(o.deadline)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) : null;
              return (
                <li key={o.id} className="flex flex-col gap-2 rounded-2xl border border-outline-variant bg-surface p-4 medium:p-5">
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                    <h2 className="min-w-0 break-words text-title-md font-semibold">{o.title}</h2>
                    <StatusPill tone="neutral">{TYPE_LABEL[o.type]}</StatusPill>
                    {tab === 'live' && <StatusPill tone={left != null && left <= 7 ? 'warn' : 'ok'}>{o.rolling ? 'Rolling' : left === 0 ? 'Closes today' : `Closes in ${left} day${left === 1 ? '' : 's'}`}</StatusPill>}
                  </div>
                  <p className="text-body-sm text-on-surface-variant">{[o.sponsor, o.levels?.join(', '), o.deadline ? `deadline ${day(o.deadline)}` : null, o.approved_by ? `approved by ${o.approved_by}` : null].filter(Boolean).join(' · ')}</p>
                  {o.summary && <p className="text-body-md">{o.summary}</p>}
                  <div className="flex flex-wrap items-center gap-1">
                    <AdminButton href={`/backoffice/scholarships?tab=edit&id=${o.id}`} variant="outlined" icon="edit">Edit</AdminButton>
                    {o.official_url && <a href={o.official_url} {...EXT} className="state-layer inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-label-lg font-semibold text-primary"><Icon name="open_in_new" size={20} />Official site</a>}
                    {tab === 'live' && <form action={expireOpportunity}><input type="hidden" name="id" value={o.id} /><ConfirmButton question={`Take “${o.title}” off the site now, as expired?`} icon="event_busy">Mark as expired</ConfirmButton></form>}
                    <form action={removeOpportunity}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="back" value={tab} /><ConfirmButton question={`Delete “${o.title}” for good? It comes off the site and out of the backoffice.`} icon="delete">Remove</ConfirmButton></form>
                  </div>
                </li>
              );
            })}
          </ul>
        );
      })()}

      {tab === 'add' && (
        <Panel title={editing ? `Edit “${editing.title}”` : from ? 'Approve a suggestion' : w ? `Add “${w.name}”` : 'Add an opportunity'}>
          {from && <p className="mb-4 text-body-md text-on-surface-variant">Found on {from.source_id ? sourceName.get(from.source_id) : 'a source'}. Open it, find the sponsor’s own page, and write the summary yourself.</p>}
          {w && <p className="mb-4 text-body-md text-on-surface-variant">From the watchlist ({openingLabel(w.usual_opening) || 'opening time not known'}). Check the official site first: add it only if it’s open now.</p>}
          {(sp.tab === 'edit' && !editing) ? <Empty>That opportunity wasn’t found.</Empty> : (
            <OpportunityForm key={editing?.id ?? from?.id ?? w?.id ?? 'new'} initial={initial} today={today} submitLabel={editing ? 'Save changes' : from ? 'Approve and publish' : 'Add and publish'} />
          )}
        </Panel>
      )}

      {tab === 'sources' && (
        <>
          <Panel title="Add a source">
            <SourceFields />
          </Panel>
          {!sources.length ? <Empty>No sources yet. Add the scholarship sites and feeds you trust, or import a CSV below.</Empty> : (
            <ul className="flex flex-col gap-3">
              {sources.map((s) => (
                <li key={s.id} className="flex flex-col gap-2 rounded-2xl border border-outline-variant bg-surface p-4 medium:p-5">
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                    <h2 className="text-title-md font-semibold">{s.name}</h2>
                    <StatusPill tone={s.active ? 'ok' : 'off'}>{s.active ? 'On' : 'Off'}</StatusPill>
                    <StatusPill tone="neutral">{s.kind === 'rss' ? 'Feed' : 'Web page'}</StatusPill>
                  </div>
                  <a href={s.url} {...EXT} className="break-all text-body-sm text-primary underline">{s.url}</a>
                  <p className="text-body-md">{s.last_checked_at ? <>Last checked {when(s.last_checked_at)}: {s.last_result}</> : 'Not checked yet.'} <span className="text-on-surface-variant">Checked every {s.check_every_days === 1 ? 'day' : `${s.check_every_days} days`}.</span></p>
                  {s.notes && <p className="text-body-sm text-on-surface-variant">{s.notes}</p>}
                  <TestSource id={s.id} />
                  <div className="flex flex-wrap items-center gap-1">
                    <details>
                      <summary className="inline-flex h-10 cursor-pointer items-center rounded-full px-3 text-label-lg font-semibold text-primary">Edit</summary>
                      <div className="mt-2"><SourceFields s={s} /></div>
                    </details>
                    <form action={setSourceActive}><input type="hidden" name="id" value={s.id} /><input type="hidden" name="active" value={String(!s.active)} /><AdminButton variant="text" icon={s.active ? 'pause' : 'play_arrow'}>{s.active ? 'Switch off' : 'Switch on'}</AdminButton></form>
                    <form action={deleteSource}><input type="hidden" name="id" value={s.id} /><ConfirmButton question={`Delete the source “${s.name}” (${s.url})? Suggestions already found from it stay.`} icon="delete">Delete</ConfirmButton></form>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Panel title="Import or export sources">
            <p className="mb-3 text-body-md text-on-surface-variant">CSV columns: name, url, kind (rss or page), active (yes or no), check_every_days, notes. Sources with the same web address are updated.</p>
            <div className="flex flex-col gap-3 medium:flex-row medium:items-end">
              <form action={importSources} className="flex flex-col gap-3 medium:flex-row medium:items-end">
                <Field label="CSV file"><input type="file" name="file" accept=".csv,text/csv" required className={fieldClass} /></Field>
                <AdminButton icon="upload" variant="outlined">Import</AdminButton>
              </form>
              <AdminButton href="/backoffice/scholarships/export?what=sources" icon="download" variant="text">Export CSV</AdminButton>
            </div>
          </Panel>
        </>
      )}

      {tab === 'watchlist' && (
        <>
          <Panel title="Starter list (PDF)">
            <p className="mb-3 text-body-md text-on-surface-variant">
              Dr B. M. Macaulay’s list of 20 national undergraduate scholarships, offered as a download on /scholarships with credit to him.{' '}
              {starter ? <>Now: <a href={starter} {...EXT} className="font-semibold text-primary underline">open the PDF</a>.</> : <strong>Not uploaded yet, so the card is hidden.</strong>}
            </p>
            <form action={saveStarterPdf} className="flex flex-col gap-3 medium:flex-row medium:items-end">
              <Field label="Upload the PDF" hint="Up to 4 MB. Stored on Cloudinary."><input type="file" name="file" accept="application/pdf,.pdf" className={fieldClass} /></Field>
              <Field label="Or paste a link"><input name="url" type="url" defaultValue={starter ?? ''} placeholder="https://res.cloudinary.com/…" className={fieldClass} /></Field>
              <AdminButton icon="upload">Save</AdminButton>
            </form>
            {starter && <form action={saveStarterPdf} className="mt-2"><input type="hidden" name="remove" value="1" /><ConfirmButton question="Take the starter list off /scholarships?" icon="delete">Take it off the site</ConfirmButton></form>}
          </Panel>
          <Panel title="Add to the watchlist">
            <WatchFields />
          </Panel>
          {!watch.length ? <Empty>The watchlist is empty. Import the CSV below.</Empty> : (
            <ul className="flex flex-col gap-3">
              {watch.map((x) => (
                <li key={x.id} className="flex flex-col gap-2 rounded-2xl border border-outline-variant bg-surface p-4 medium:p-5">
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                    <h2 className="min-w-0 break-words text-title-md font-semibold">{x.name}</h2>
                    <StatusPill tone={x.opening_months.length ? 'neutral' : 'off'}>{x.usual_opening ? `Usually ${openingLabel(x.usual_opening)}` : 'Opening not known'}</StatusPill>
                  </div>
                  <p className="text-body-sm text-on-surface-variant">{[x.fields, x.levels.join(', '), x.min_cgpa ? `CGPA ${x.min_cgpa}` : null, x.amount, x.source].filter(Boolean).join(' · ')}</p>
                  {x.other_requirements && <p className="text-body-md">{x.other_requirements}</p>}
                  <p className="text-body-sm text-on-surface-variant">Matched by: {[x.name, ...x.aliases].join(', ')}</p>
                  <div className="flex flex-wrap items-center gap-1">
                    <AdminButton href={`/backoffice/scholarships?tab=add&watch=${x.id}`} variant="outlined" icon="add">Add it now</AdminButton>
                    <details>
                      <summary className="inline-flex h-10 cursor-pointer items-center rounded-full px-3 text-label-lg font-semibold text-primary">Edit</summary>
                      <div className="mt-2"><WatchFields x={x} /></div>
                    </details>
                    <form action={deleteWatch}><input type="hidden" name="id" value={x.id} /><ConfirmButton question={`Delete “${x.name}” from the watchlist? Opportunities already added stay.`} icon="delete">Delete</ConfirmButton></form>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Panel title="Import or export the watchlist">
            <p className="mb-3 text-body-md text-on-surface-variant">CSV columns, exactly: name, fields, levels, min_cgpa, usual_opening, amount, other_requirements, source. “November-December” becomes November and December; “Flexible” means no set month. A name already on the list is updated.</p>
            <div className="flex flex-col gap-3 medium:flex-row medium:items-end">
              <form action={importWatchlist} className="flex flex-col gap-3 medium:flex-row medium:items-end">
                <Field label="CSV file"><input type="file" name="file" accept=".csv,text/csv" required className={fieldClass} /></Field>
                <AdminButton icon="upload" variant="outlined">Import</AdminButton>
              </form>
              <AdminButton href="/backoffice/scholarships/export?what=watchlist" icon="download" variant="text">Export CSV</AdminButton>
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}

/** Draft (not published), Published, or Expired (by status, or a deadline that has passed). */
function statusOf(o: Opp, today: string): 'Draft' | 'Published' | 'Expired' {
  if (o.status === 'suggested') return 'Draft';
  if (o.status === 'expired' || (!o.rolling && o.deadline && d10(o.deadline) < today)) return 'Expired';
  return 'Published';
}

/** The All opportunities filters, from the URL: type, status (draft / published / expired), open to FUTA, needs a link. */
function filterAll(opps: Opp[], sp: Record<string, string | undefined>, today: string): Opp[] {
  const want = { draft: 'Draft', published: 'Published', expired: 'Expired' }[sp.status ?? ''];
  return opps.filter((o) => (!sp.type || o.type === sp.type) && (!want || statusOf(o, today) === want)
    && (!sp.futa || o.open_to_futa === sp.futa) && (sp.link !== 'missing' || !o.official_url));
}

const ago = (iso: string) => {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
};
const SIGNAL: Record<string, { label: string; tone: 'ok' | 'off' | 'warn' | 'neutral' }> = {
  open: { label: 'Looks open', tone: 'ok' }, closed: { label: 'Looks closed', tone: 'off' }, changed: { label: 'Page changed', tone: 'warn' },
  unreachable: { label: 'Unreachable', tone: 'warn' }, unknown: { label: 'Not clear', tone: 'neutral' },
};

/** What the watcher last saw, and when. */
function WatchBadge({ o }: { o: Opp }) {
  if (o.watch_enabled === false) return <span className="text-body-sm text-on-surface-variant">Not watched{o.open_to_futa === 'No' ? ' (not for FUTA)' : ''}</span>;
  if (!o.official_url && !o.watch_url) return <span className="text-body-sm text-on-surface-variant">Nothing to watch yet</span>;
  if (!o.last_checked_at) return <span className="text-body-sm text-on-surface-variant">Not checked yet</span>;
  const sig = SIGNAL[o.last_signal ?? 'unknown'] ?? SIGNAL.unknown;
  return (
    <div className="flex flex-col items-start gap-1">
      <StatusPill tone={(o.fail_count ?? 0) >= 3 ? 'warn' : sig.tone}>{(o.fail_count ?? 0) >= 3 ? 'Check by hand' : sig.label}</StatusPill>
      <span className="text-body-sm text-on-surface-variant">Checked {ago(o.last_checked_at)}</span>
      {o.last_signal_detail && <span className="text-body-sm text-on-surface-variant break-words">{o.last_signal_detail}</span>}
    </div>
  );
}

function SourceFields({ s }: { s?: Src }) {
  return (
    <form action={saveSource} className="flex flex-col gap-4">
      {s && <input type="hidden" name="id" value={s.id} />}
      <div className="grid gap-4 medium:grid-cols-2">
        <Field label="Name" required><input name="name" required maxLength={120} defaultValue={s?.name} className={fieldClass} placeholder="e.g. Scholarship Region Nigeria" /></Field>
        <Field label="Web address" required><input name="url" type="url" required defaultValue={s?.url} className={fieldClass} placeholder="https://" /></Field>
      </div>
      <div className="grid gap-4 medium:grid-cols-2">
        <Field label="What it is">
          <select name="kind" defaultValue={s?.kind ?? 'page'} className={fieldClass}><option value="page">A web page (its links and headings are read)</option><option value="rss">A feed (RSS or Atom)</option></select>
        </Field>
        <Field label="Check every (days)"><input name="check_every_days" type="number" min={1} max={30} defaultValue={s?.check_every_days ?? 1} className={fieldClass} /></Field>
      </div>
      <Field label="Notes"><input name="notes" maxLength={1000} defaultValue={s?.notes ?? ''} className={fieldClass} /></Field>
      <div><AdminButton icon="check">{s ? 'Save source' : 'Add source'}</AdminButton></div>
    </form>
  );
}

function WatchFields({ x }: { x?: Watch }) {
  return (
    <form action={saveWatch} className="flex flex-col gap-4">
      {x && <input type="hidden" name="id" value={x.id} />}
      <Field label="Name" required><input name="name" required maxLength={200} defaultValue={x?.name} className={fieldClass} /></Field>
      <Field label="Also known as" hint="Comma-separated, for matching what the daily job finds, e.g. NLNG, Nigeria LNG. Leave empty to work them out from the name.">
        <input name="aliases" defaultValue={x?.aliases.join(', ')} className={fieldClass} />
      </Field>
      <div className="grid gap-4 medium:grid-cols-3">
        <Field label="Fields"><input name="fields" maxLength={200} defaultValue={x?.fields ?? ''} className={fieldClass} placeholder={FIELDS.map((f) => f.label).join(' or ')} /></Field>
        <Field label="Levels" hint="e.g. 100L;200L or Any level"><input name="levels" defaultValue={x?.levels.join(';')} className={fieldClass} /></Field>
        <Field label="Minimum CGPA"><input name="min_cgpa" maxLength={120} defaultValue={x?.min_cgpa ?? ''} className={fieldClass} /></Field>
      </div>
      <div className="grid gap-4 medium:grid-cols-3">
        <Field label="Usually opens" hint="e.g. November-December, June, Flexible"><input name="usual_opening" maxLength={60} defaultValue={x?.usual_opening ?? ''} className={fieldClass} /></Field>
        <Field label="Amount"><input name="amount" maxLength={200} defaultValue={x?.amount ?? ''} className={fieldClass} /></Field>
        <Field label="Official link"><input name="official_url" type="url" defaultValue={x?.official_url ?? ''} className={fieldClass} placeholder="https://" /></Field>
      </div>
      <Field label="Other requirements"><input name="other_requirements" maxLength={500} defaultValue={x?.other_requirements ?? ''} className={fieldClass} /></Field>
      <Field label="Source of this entry"><input name="source" maxLength={200} defaultValue={x?.source ?? ''} className={fieldClass} placeholder="e.g. Dr B.M. Macaulay list" /></Field>
      <div><AdminButton icon="check">{x ? 'Save' : 'Add to the watchlist'}</AdminButton></div>
    </form>
  );
}
