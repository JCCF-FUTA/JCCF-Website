'use client';

import { Fragment, useMemo, useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import { birthdayKey } from '@/lib/contacts/birthday';
import type { Member } from '@/lib/lists/data';
import { StatusPill } from '../../ui';
import { field } from '../Fields';
import { ChangeButton, dash, PersonLink, Tick, useUI, type ScreenOptions } from './shared';

const PAGE = 50;
const NONE = '__none__';
const by = (a: string | null | undefined, b: string | null | undefined) =>
  !a && !b ? 0 : !a ? 1 : !b ? -1 : a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true });

type Col = { key: string; label: string; show: (m: Member) => React.ReactNode; sort: (a: Member, b: Member) => number; wrap?: boolean };

const newest = (a: Member, b: Member) => (b.generation ?? -1) - (a.generation ?? -1) || by(b.session, a.session);

/** An empty email or phone: a quiet button that opens Change to fill it in. */
function AddDetail({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="state-layer -mx-2 -my-1 inline-flex min-h-8 items-center gap-1 rounded-bo-pill px-2 text-bo-small font-semibold text-bo-brand-strong">
      <Icon name="add" size={16} /> {label}
    </button>
  );
}

/** The columns a list shows, after the name: what its people are on it for. */
function columns(o: ScreenOptions, edit: (m: Member) => void): Col[] {
  const s = o.slug;
  const c: Col[] = [];
  if (s === 'alumni') {
    c.push({ key: 'generation', label: 'Generation', show: (m) => m.generation ?? dash, sort: (a, b) => (a.generation ?? 100) - (b.generation ?? 100), wrap: false });
    c.push({ key: 'generationName', label: 'Generation name', show: (m) => m.generationName ?? dash, sort: (a, b) => by(a.generationName, b.generationName) });
  }
  if (s === 'household-executives') c.push({ key: 'office', label: 'Office', show: (m) => m.office ?? m.position ?? dash, sort: (a, b) => a.officeOrder - b.officeOrder });
  if (s === 'jccf-unit-assistants') c.push({ key: 'unit', label: 'Unit', show: (m) => m.unit ?? dash, sort: (a, b) => a.unitOrder - b.unitOrder });
  if (o.rule.usesPosition) c.push({ key: 'position', label: s === 'alumni' ? 'Position held' : 'Position', show: (m) => m.position ?? dash, sort: (a, b) => by(a.position, b.position) });
  if (o.rule.usesFellowship) c.push({ key: 'fellowship', label: 'Fellowship', show: (m) => m.fellowship ?? dash, sort: (a, b) => by(a.fellowship, b.fellowship) });
  if (o.rule.usesSession) c.push({ key: 'session', label: 'Session', show: (m) => m.session ?? <span className="text-bo-ink-muted">No session</span>, sort: newest, wrap: false });
  if (s !== 'alumni') {
    c.push({ key: 'email', label: 'Email', show: (m) => m.email ?? <AddDetail label="Add email" onClick={() => edit(m)} />, sort: (a, b) => by(a.email, b.email), wrap: false });
    c.push({ key: 'phone', label: 'Phone', show: (m) => m.phone ?? <AddDetail label="Add phone" onClick={() => edit(m)} />, sort: (a, b) => by(a.phone, b.phone), wrap: false });
    c.push({ key: 'birthday', label: 'Birthday', show: (m) => m.birthday || dash, sort: (a, b) => birthdayKey(a.birthdayDay, a.birthdayMonth) - birthdayKey(b.birthdayDay, b.birthdayMonth), wrap: false });
  }
  c.push({ key: 'status', label: 'Status', show: (m) => <Status m={m} />, sort: (a, b) => Number(b.isCurrent) - Number(a.isCurrent) });
  return c;
}

function Status({ m }: { m: Member }) {
  return (
    <span className="flex flex-wrap items-start gap-1">
      <StatusPill tone={m.isCurrent ? 'ok' : 'off'}>{m.isCurrent ? 'Current' : 'Past'}</StatusPill>
      {m.unsubscribed && <StatusPill tone="warn">Unsubscribed</StatusPill>}
    </span>
  );
}

/** Alumni: by the position they held. School Officials: current holders, then past. */
export type GroupBy = 'position' | 'status' | null;
const groupOf = (g: GroupBy, m: Member) => (g === 'position' ? m.position || 'No position recorded' : g === 'status' ? (m.isCurrent ? 'Current holders' : 'Past holders') : '');

/**
 * Everyone on a list. Search and filters work on what the page already loaded (nothing typed goes into a
 * URL). The header checkbox ticks this page; then “Select all N” ticks everyone who matches.
 */
export function MembersTable({ groupBy = null }: { groupBy?: GroupBy }) {
  const { o, members, selected, select, edit } = useUI();
  const cols = useMemo(() => columns(o, edit), [o, edit]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'all' | 'current' | 'past'>('all');
  const [session, setSession] = useState('');
  const [fellowship, setFellowship] = useState('');
  const [seat, setSeat] = useState('');
  const [position, setPosition] = useState('');
  const [generations, setGenerations] = useState<Set<string>>(new Set());
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>(() => o.slug === 'alumni' ? { key: 'generation', dir: -1 } : { key: groupBy ? 'session' : 'name', dir: 1 });
  const [page, setPage] = useState(0);

  const positions = useMemo(() => [...new Set(members.map((m) => m.position).filter(Boolean) as string[])].sort(by), [members]);
  const generationOptions = useMemo(() => [...new Set(members.map((m) => m.generation).filter((g): g is number => g != null))].sort((a, b) => b - a), [members]);
  const fellowships = useMemo(() => [...new Set(members.map((m) => m.fellowship).filter(Boolean) as string[])].sort(by), [members]);
  const seats = o.slug === 'household-executives' ? o.offices : o.slug === 'jccf-unit-assistants' ? o.units : [];
  const seatOf = (m: Member) => (o.slug === 'household-executives' ? m.officeId : m.unitId);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = members.filter((m) =>
      (status === 'all' || (status === 'current') === m.isCurrent)
      && (!session || (session === NONE ? !m.sessionId : m.sessionId === session))
      && (!fellowship || (fellowship === NONE ? !m.fellowship : m.fellowship === fellowship))
      && (!seat || seatOf(m) === seat)
      && (!position || m.position === position)
      && (!generations.size || (m.generation == null ? generations.has(NONE) : generations.has(String(m.generation))))
      && (!needle || [m.name, m.title, ...(o.slug === 'alumni' ? [] : [m.email, m.phone]), m.fellowship, m.fellowshipName, m.position, m.session, m.office, m.unit, m.generationName].some((v) => v?.toLowerCase().includes(needle))));
    const col = cols.find((c) => c.key === sort.key);
    const cmp = (a: Member, b: Member) => (sort.key === 'name'
      ? by(a.name, b.name) * sort.dir
      : sort.key === 'generation' && (a.generation == null) !== (b.generation == null)
        ? (a.generation == null ? 1 : -1)
        : col ? col.sort(a, b) * sort.dir : 0) || newest(a, b) || by(a.name, b.name);
    return groupBy
      ? out.sort((a, b) => by(groupOf(groupBy, a), groupOf(groupBy, b)) || newest(a, b) || by(a.position, b.position) || by(a.name, b.name))
      : out.sort(cmp);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seatOf only reads o.slug
  }, [members, q, status, session, fellowship, seat, position, generations, sort, cols, groupBy, o.slug]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const at = Math.min(page, pages - 1);
  const shown = rows.slice(at * PAGE, at * PAGE + PAGE);
  const pageTicked = shown.length > 0 && shown.every((m) => selected.has(m.id));
  const allTicked = rows.length > 0 && rows.every((m) => selected.has(m.id));
  const filtered = !!(q || status !== 'all' || session || fellowship || seat || position || generations.size);
  const reset = (fn: () => void) => { fn(); setPage(0); };

  const head = (
    <thead className="bg-bo-surface-muted text-bo-small text-bo-ink-muted">
      <tr>
        <th className="w-12 p-3">
          <input type="checkbox" checked={pageTicked} onChange={() => select(shown.map((m) => m.id), !pageTicked)} aria-label="Select everyone on this page" className="size-5 accent-bo-brand" />
        </th>
        {[{ key: 'name', label: 'Name' }, ...cols].map((c) => (
          <th key={c.key} className="p-3 font-semibold" aria-sort={!groupBy && sort.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
            {groupBy ? c.label : (
              <button type="button" onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? (-s.dir as 1 | -1) : 1 }))}
                className="-mx-1 inline-flex min-h-11 items-center gap-1 rounded-bo-sm px-1 whitespace-nowrap hover:text-bo-ink">
                {c.label}
                <Icon name={sort.key !== c.key ? 'unfold_more' : sort.dir === 1 ? 'arrow_upward' : 'arrow_downward'} size={16} />
              </button>
            )}
          </th>
        ))}
        <th className="p-3"><span className="sr-only">Change</span></th>
      </tr>
    </thead>
  );

  const groupStarts = (i: number) => groupBy && (i === 0 || groupOf(groupBy, shown[i - 1]) !== groupOf(groupBy, shown[i]));
  const groupCount = (m: Member) => rows.filter((r) => groupOf(groupBy, r) === groupOf(groupBy, m)).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 medium:grid-cols-2 expanded:grid-cols-4">
        <label className="flex flex-col gap-1 text-bo-nav font-semibold expanded:col-span-2">
          Search
          <input type="search" value={q} onChange={(e) => reset(() => setQ(e.target.value))} placeholder={o.slug === 'alumni' ? 'Name, generation, position or fellowship…' : 'Name, email, phone, fellowship…'} autoComplete="off" className={field} />
        </label>
        <label className="flex flex-col gap-1 text-bo-nav font-semibold">
          Show
          <select value={status} onChange={(e) => reset(() => setStatus(e.target.value as typeof status))} className={field}>
            <option value="all">Current and past</option>
            <option value="current">Current only</option>
            <option value="past">Past only</option>
          </select>
        </label>
        {o.rule.usesSession && (
          <label className="flex flex-col gap-1 text-bo-nav font-semibold">
            Session
            <select value={session} onChange={(e) => reset(() => setSession(e.target.value))} className={field}>
              <option value="">Any session</option>
              {o.sessions.map((s) => <option key={s.id} value={s.id}>{s.label} · {s.generation}</option>)}
              {members.some((m) => !m.sessionId) && <option value={NONE}>No session</option>}
            </select>
          </label>
        )}
        {o.slug === 'alumni' && (
          <fieldset className="min-w-0">
            <legend className="mb-1 text-bo-nav font-semibold">Generation</legend>
            <details className="group relative">
              <summary className={`${field} flex cursor-pointer list-none items-center justify-between gap-2`}>
                <span>{generations.size ? `${generations.size} selected` : 'Any generation'}</span>
                <Icon name="expand_more" size={20} />
              </summary>
              <div className="absolute z-20 mt-1 max-h-64 w-full min-w-56 overflow-y-auto rounded-bo-md border border-bo-line bg-bo-surface p-2 shadow-bo-pop">
                {[...generationOptions.map(String), ...(members.some((m) => m.generation == null) ? [NONE] : [])].map((value) => {
                  const label = value === NONE ? 'No generation recorded' : `Generation ${value}`;
                  return <label key={value} className="flex min-h-11 items-center gap-2 px-2 text-bo-body font-normal">
                    <input type="checkbox" checked={generations.has(value)} onChange={(e) => reset(() => setGenerations((old) => { const next = new Set(old); if (e.target.checked) next.add(value); else next.delete(value); return next; }))} className="size-5 accent-bo-brand" />
                    {label}
                  </label>;
                })}
              </div>
            </details>
          </fieldset>
        )}
        {seats.length > 0 && (
          <label className="flex flex-col gap-1 text-bo-nav font-semibold">
            {o.slug === 'household-executives' ? 'Office' : 'Unit'}
            <select value={seat} onChange={(e) => reset(() => setSeat(e.target.value))} className={field}>
              <option value="">{o.slug === 'household-executives' ? 'Any office' : 'Any unit'}</option>
              {seats.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
          </label>
        )}
        {o.rule.usesFellowship && (
          <label className="flex flex-col gap-1 text-bo-nav font-semibold">
            Fellowship
            <select value={fellowship} onChange={(e) => reset(() => setFellowship(e.target.value))} className={field}>
              <option value="">Any fellowship</option>
              {fellowships.map((f) => <option key={f} value={f}>{f}</option>)}
              {members.some((m) => !m.fellowship) && <option value={NONE}>No fellowship</option>}
            </select>
          </label>
        )}
        {o.rule.usesPosition && positions.length > 0 && (
          <label className="flex flex-col gap-1 text-bo-nav font-semibold">
            Position
            <select value={position} onChange={(e) => reset(() => setPosition(e.target.value))} className={field}>
              <option value="">Any position</option>
              {positions.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-bo-body" aria-live="polite">
        <label className="flex min-h-11 items-center gap-2 medium:hidden">
          <input type="checkbox" checked={pageTicked} onChange={() => select(shown.map((m) => m.id), !pageTicked)} className="size-5 accent-bo-brand" /> Select this page
        </label>
        <span className="text-bo-ink-muted">
          {rows.length === members.length ? `${members.length} ${members.length === 1 ? 'entry' : 'entries'}` : `${rows.length} of ${members.length} match`}
          {filtered && (
            <button type="button" onClick={() => reset(() => { setQ(''); setStatus('all'); setSession(''); setFellowship(''); setSeat(''); setPosition(''); setGenerations(new Set()); })}
              className="state-layer ml-2 inline-flex min-h-11 items-center rounded-bo-pill px-2 font-semibold text-bo-brand-strong">Clear filters</button>
          )}
        </span>
      </div>
      {pageTicked && rows.length > shown.length && (
        <p className="flex flex-wrap items-center gap-x-2 rounded-bo-md bg-bo-brand-tint px-4 py-2 text-bo-body text-bo-ink">
          {allTicked ? <>All {rows.length} {filtered ? 'people who match' : 'people in this list'} are selected.</> : <>All {shown.length} on this page are selected.</>}
          <button type="button" onClick={() => select(rows.map((m) => m.id), !allTicked)} className="state-layer inline-flex min-h-11 items-center rounded-bo-pill px-2 font-semibold underline underline-offset-2">
            {allTicked ? 'Clear the selection' : `Select all ${rows.length} ${filtered ? 'people who match' : 'people in this list'}`}
          </button>
        </p>
      )}

      {!rows.length ? (
        <p className="rounded-bo-md border border-dashed border-bo-line bg-bo-surface p-8 text-center text-bo-body text-bo-ink-muted">
          {members.length ? 'Nobody matches. Clear the search or filters.' : 'Nobody on this list yet. Use “Add person” or “Import spreadsheet”.'}
        </p>
      ) : (
        <>
          {/* Phones: one card per entry. */}
          <ul className="flex flex-col rounded-bo-md border border-bo-line bg-bo-surface px-3 medium:hidden">
            {shown.map((m, i) => (
              <Fragment key={m.id}>
                {groupStarts(i) && <li className="-mx-3 bg-bo-surface-muted px-3 py-2 text-bo-body-strong font-semibold first:rounded-t-bo-md">{groupOf(groupBy, m)} <span className="font-normal text-bo-ink-muted">({groupCount(m)})</span></li>}
                <li className="flex gap-3 border-b border-bo-line py-3 last:border-0">
                  <Tick m={m} className="mt-1" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1 text-bo-body">
                    <PersonLink m={m} />
                    {cols.filter((c) => !['email', 'phone', 'birthday', 'status'].includes(c.key)).map((c) => (
                      <span key={c.key} className="text-bo-ink-muted"><span className="sr-only">{c.label}: </span>{c.show(m)}</span>
                    ))}
                    {o.slug !== 'alumni' && m.email && <span className="break-all text-bo-ink-muted">{m.email}</span>}
                    {o.slug !== 'alumni' && m.phone && <span className="text-bo-ink-muted">{m.phone}</span>}
                    {o.slug !== 'alumni' && m.birthday && <span className="flex items-center gap-1 text-bo-ink-muted"><Icon name="cake" size={16} /> {m.birthday}</span>}
                    <Status m={m} />
                  </div>
                  <ChangeButton m={m} />
                </li>
              </Fragment>
            ))}
          </ul>

          <div className="hidden overflow-x-auto rounded-bo-xl border border-bo-line bg-bo-surface shadow-bo-card medium:block">
            <table className="w-full min-w-[52rem] text-left text-bo-body">
              {head}
              <tbody>
                {shown.map((m, i) => (
                  <Fragment key={m.id}>
                    {groupStarts(i) && (
                      <tr className="border-b border-bo-line bg-bo-surface-muted">
                        <th colSpan={cols.length + 3} scope="colgroup" className="px-3 py-2 text-left text-bo-body-strong font-semibold">
                          {groupOf(groupBy, m)} <span className="font-normal text-bo-ink-muted">({groupCount(m)})</span>
                        </th>
                      </tr>
                    )}
                    <tr className={cn('border-b border-bo-line align-top last:border-0', selected.has(m.id) && 'bg-bo-brand-tint/40')}>
                      <td className="p-3"><Tick m={m} /></td>
                      <td className="min-w-40 p-3"><PersonLink m={m} /></td>
                      {cols.map((c) => <td key={c.key} className={cn('p-3', c.wrap === false && 'whitespace-nowrap')}>{c.show(m)}</td>)}
                      <td className="px-3 py-1.5 text-right"><ChangeButton m={m} /></td>
                    </tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {pages > 1 && (
            <nav aria-label="Pages" className="flex items-center justify-between gap-3 text-bo-body">
              <button type="button" disabled={at === 0} onClick={() => setPage(at - 1)}
                className="state-layer inline-flex h-11 items-center gap-1 rounded-bo-pill border border-bo-line px-4 font-semibold disabled:opacity-40">
                <Icon name="chevron_left" size={20} /> Previous
              </button>
              <span className="tabular-nums">{at * PAGE + 1}–{Math.min(rows.length, at * PAGE + PAGE)} of {rows.length}</span>
              <button type="button" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}
                className="state-layer inline-flex h-11 items-center gap-1 rounded-bo-pill border border-bo-line px-4 font-semibold disabled:opacity-40">
                Next <Icon name="chevron_right" size={20} />
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
