'use client';

import Link from 'next/link';
import { useMemo, useState, useTransition } from 'react';
import { cn } from '@/lib/cn';
import { csvRow } from '@/lib/csv';
import { Icon } from '@/components/ui/Icon';
import { birthdayKey, formatBirthday } from '@/lib/contacts/birthday';
import { sessionKey, type MemberRow } from '@/lib/contacts/fields';
import { ConfirmButton } from '../../ConfirmButton';
import { StatusPill } from '../../ui';
import { copyToAlumni, markPast, removeMembership, type BulkResult } from '../actions';
import { field } from '../Fields';

type SortKey = 'name' | 'position' | 'fellowship' | 'session' | 'email' | 'birthday' | 'status';
const COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'name', label: 'Name' }, { key: 'position', label: 'Position' }, { key: 'fellowship', label: 'Fellowship' },
  { key: 'session', label: 'Session' }, { key: 'email', label: 'Email' }, { key: 'birthday', label: 'Birthday' }, { key: 'status', label: 'Status' },
];
const NONE = '__none__';
const by = (a: string | null | undefined, b: string | null | undefined) =>
  !a && !b ? 0 : !a ? 1 : !b ? -1 : a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true });

/** Is this column empty for the row? Empty cells sort last whichever way the column is sorted. */
function blank(key: SortKey, m: MemberRow) {
  switch (key) {
    case 'position': return !m.position;
    case 'fellowship': return !m.contact.fellowship;
    case 'session': return !m.session;
    case 'email': return !m.contact.email;
    case 'birthday': return birthdayKey(m.contact.birthday_day, m.contact.birthday_month) === 9999;
    default: return false;
  }
}

function compare(key: SortKey, a: MemberRow, b: MemberRow) {
  switch (key) {
    case 'name': return by(a.contact.full_name, b.contact.full_name);
    case 'position': return by(a.position, b.position);
    case 'fellowship': return by(a.contact.fellowship, b.contact.fellowship);
    case 'session': return sessionKey(b.session) - sessionKey(a.session); // newest first
    case 'email': return by(a.contact.email, b.contact.email);
    case 'birthday': return birthdayKey(a.contact.birthday_day, a.contact.birthday_month) - birthdayKey(b.contact.birthday_day, b.contact.birthday_month);
    case 'status': return Number(b.is_current) - Number(a.is_current);
  }
}

/** Download rows as a CSV in the import template's columns, so an export can be edited and imported back. */
function downloadCsv(rows: MemberRow[], listName: string, slug: string) {
  const lines = [
    'full_name,email,phone,list,position,fellowship,session,birthday_day,birthday_month,current',
    ...rows.map((r) => csvRow([r.contact.full_name, r.contact.email, r.contact.phone, slug, r.position, r.contact.fellowship, r.session,
      r.contact.birthday_day, r.contact.birthday_month, r.is_current ? 'yes' : 'no'])),
  ];
  const url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `jccf-${slug}-${new Date().toISOString().slice(0, 10)}.csv` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return `Downloaded ${rows.length} ${rows.length === 1 ? 'row' : 'rows'} from “${listName}”.`;
}

function Status({ m }: { m: MemberRow }) {
  return (
    <span className="flex flex-wrap items-start gap-1 medium:flex-col">
      <StatusPill tone={m.is_current ? 'ok' : 'off'}>{m.is_current ? 'Current' : 'Past'}</StatusPill>
      {m.contact.unsubscribed_at && <StatusPill tone="warn">Unsubscribed</StatusPill>}
    </span>
  );
}

const personHref = (m: MemberRow, slug: string) => `/backoffice/contacts/person/${m.contact.id}?from=${slug}`;

function RemoveButton({ m, listName }: { m: MemberRow; listName: string }) {
  return (
    <form action={removeMembership.bind(null, m.id)}>
      <ConfirmButton question={`Take ${m.contact.full_name}${m.position ? ` (${m.position}${m.session ? `, ${m.session}` : ''})` : ''} off “${listName}”? They stay in contacts and on any other list.`} icon="person_remove">
        Remove<span className="sr-only"> {m.contact.full_name}</span>
      </ConfirmButton>
    </form>
  );
}

type RowProps = { rows: MemberRow[]; slug: string; listName: string; selected: Set<string>; toggle: (id: string) => void; showPosition?: boolean };

/** Phones: one card per entry. */
function Cards({ rows, slug, listName, selected, toggle, showPosition = true }: RowProps) {
  return (
    <ul className="flex flex-col divide-y divide-outline-variant rounded-xl border border-outline-variant bg-surface px-3 medium:hidden">
      {rows.map((m) => (
        <li key={m.id} className="flex gap-3 py-3">
          <input type="checkbox" checked={selected.has(m.id)} onChange={() => toggle(m.id)} aria-label={`Select ${m.contact.full_name}`} className="mt-1 size-5 shrink-0 accent-primary" />
          <div className="flex min-w-0 flex-1 flex-col gap-1 text-body-md">
            <Link href={personHref(m, slug)} className="font-semibold text-primary">{m.contact.full_name}</Link>
            {((showPosition && m.position) || m.session) && <span>{[showPosition ? m.position : null, m.session].filter(Boolean).join(' · ')}</span>}
            {m.contact.fellowship && <span className="text-on-surface-variant">{m.contact.fellowship}</span>}
            {m.contact.email && <span className="break-all text-on-surface-variant">{m.contact.email}</span>}
            {formatBirthday(m.contact.birthday_day, m.contact.birthday_month) && (
              <span className="flex items-center gap-1 text-on-surface-variant"><Icon name="cake" size={16} /> {formatBirthday(m.contact.birthday_day, m.contact.birthday_month)}</span>
            )}
            <Status m={m} />
          </div>
          <RemoveButton m={m} listName={listName} />
        </li>
      ))}
    </ul>
  );
}

const dash = <span className="text-on-surface-variant">–</span>;

/** Wider screens: table rows. */
function TableRows({ rows, slug, listName, selected, toggle, showPosition = true }: RowProps) {
  return rows.map((m) => (
    <tr key={m.id} className="border-b border-outline-variant align-top last:border-0">
      <td className="p-3"><input type="checkbox" checked={selected.has(m.id)} onChange={() => toggle(m.id)} aria-label={`Select ${m.contact.full_name}`} className="size-5 accent-primary" /></td>
      <td className="min-w-36 p-3"><Link href={personHref(m, slug)} className="font-semibold text-primary">{m.contact.full_name}</Link></td>
      {showPosition && <td className="p-3">{m.position ?? dash}</td>}
      <td className="p-3">{m.contact.fellowship ?? dash}</td>
      <td className="p-3 whitespace-nowrap">{m.session ?? dash}</td>
      <td className="p-3 whitespace-nowrap">{m.contact.email ?? dash}</td>
      <td className="p-3 whitespace-nowrap">{formatBirthday(m.contact.birthday_day, m.contact.birthday_month) || dash}</td>
      <td className="p-3"><Status m={m} /></td>
      <td className="px-3 py-1.5 text-right"><RemoveButton m={m} listName={listName} /></td>
    </tr>
  ));
}

/**
 * One list's people: search, filter, sort, and bulk actions. Everything happens in the browser on rows
 * the page already loaded, so nothing typed in the search box ends up in a URL.
 * `grouped` (Alumni): one block per position, newest session first.
 */
export function ListTable({ listId, slug, listName, members, grouped, canCopyToAlumni }: {
  listId: string; slug: string; listName: string; members: MemberRow[]; grouped: boolean; canCopyToAlumni: boolean;
}) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'all' | 'current' | 'past'>('all');
  const [position, setPosition] = useState('');
  const [session, setSession] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'name', dir: 1 });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<BulkResult | null>(null);
  const [pending, start] = useTransition();

  const positions = useMemo(() => [...new Set(members.map((m) => m.position).filter(Boolean) as string[])].sort(by), [members]);
  const sessions = useMemo(() => [...new Set(members.map((m) => m.session).filter(Boolean) as string[])].sort((a, b) => sessionKey(b) - sessionKey(a) || by(a, b)), [members]);
  const hasNoPosition = members.some((m) => !m.position);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = members.filter((m) =>
      (status === 'all' || (status === 'current') === m.is_current)
      && (!position || (position === NONE ? !m.position : m.position === position))
      && (!session || m.session === session)
      && (!needle || [m.contact.full_name, m.contact.email, m.contact.phone, m.contact.fellowship, m.position, m.session].some((v) => v?.toLowerCase().includes(needle))));
    return grouped
      ? out.sort((a, b) => compare('session', a, b) || compare('name', a, b))
      : out.sort((a, b) => Number(blank(sort.key, a)) - Number(blank(sort.key, b)) || sort.dir * compare(sort.key, a, b) || compare('name', a, b));
  }, [members, q, status, position, session, sort, grouped]);

  const groups = useMemo(() => {
    if (!grouped) return null;
    const map = new Map<string, MemberRow[]>();
    for (const r of rows) map.set(r.position ?? '', [...(map.get(r.position ?? '') ?? []), r]);
    return [...map.entries()].sort(([a], [b]) => by(a, b));
  }, [rows, grouped]);

  const chosen = rows.filter((r) => selected.has(r.id));
  const currentCount = members.filter((m) => m.is_current).length;
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allShown = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggleAll = () => setSelected(allShown ? new Set() : new Set(rows.map((r) => r.id)));
  /** Tick or untick a set of rows (one alumni group), leaving other selections alone. */
  const toggleSome = (some: MemberRow[]) => setSelected((s) => {
    const n = new Set(s);
    const all = some.every((r) => n.has(r.id));
    for (const r of some) { if (all) n.delete(r.id); else n.add(r.id); }
    return n;
  });
  const run = (fn: () => Promise<BulkResult>) => start(async () => { const res = await fn(); setResult(res); if (res.ok) setSelected(new Set()); });
  const filtered = q || status !== 'all' || position || session;
  const shared = { slug, listName, selected, toggle };

  const head = (cols: typeof COLUMNS, sortable: boolean, scope: MemberRow[] = rows, label = 'everyone shown') => (
    <thead>
      <tr className="border-b border-outline-variant text-on-surface-variant">
        <th className="w-12 p-3"><input type="checkbox" checked={scope.length > 0 && scope.every((r) => selected.has(r.id))} onChange={() => toggleSome(scope)} aria-label={`Select ${label}`} className="size-5 accent-primary" /></th>
        {cols.map((c) => (
          <th key={c.key} className="p-3 font-semibold" aria-sort={sortable && sort.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
            {sortable ? (
              <button type="button" onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? (-s.dir as 1 | -1) : 1 }))} className="-mx-1 inline-flex min-h-10 items-center gap-1 rounded px-1 hover:text-on-surface">
                {c.label}
                <Icon name={sort.key !== c.key ? 'unfold_more' : sort.dir === 1 ? 'arrow_upward' : 'arrow_downward'} size={16} />
              </button>
            ) : c.label}
          </th>
        ))}
        <th className="p-3"><span className="sr-only">Actions</span></th>
      </tr>
    </thead>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 medium:grid-cols-2 expanded:grid-cols-[2fr_1fr_1fr_1fr]">
        <label className="flex flex-col gap-1 text-label-lg font-semibold">
          Search
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email, phone, fellowship…" autoComplete="off" className={field} />
        </label>
        <label className="flex flex-col gap-1 text-label-lg font-semibold">
          Show
          <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className={field}>
            <option value="all">Current and past</option>
            <option value="current">Current only</option>
            <option value="past">Past only</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-label-lg font-semibold">
          Position
          <select value={position} onChange={(e) => setPosition(e.target.value)} className={field}>
            <option value="">Any position</option>
            {positions.map((p) => <option key={p} value={p}>{p}</option>)}
            {hasNoPosition && <option value={NONE}>No position</option>}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-label-lg font-semibold">
          Session
          <select value={session} onChange={(e) => setSession(e.target.value)} className={field}>
            <option value="">Any session</option>
            {sessions.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-container p-3">
        <label className="flex min-h-10 items-center gap-2 text-body-md medium:hidden">
          <input type="checkbox" checked={allShown} onChange={toggleAll} className="size-5 accent-primary" /> Select all shown
        </label>
        <span className="mr-auto text-body-md" aria-live="polite">
          {chosen.length ? <><strong className="tabular-nums">{chosen.length}</strong> selected</> : <>{rows.length} of {members.length} shown{filtered ? ' (filtered)' : ''}</>}
        </span>
        <button type="button" disabled={pending || !chosen.length} onClick={() => run(() => markPast(listId, chosen.map((r) => r.id)))}
          className="state-layer inline-flex h-10 items-center gap-1.5 rounded-full border border-outline-variant bg-surface px-4 text-label-lg font-semibold disabled:opacity-50">
          <Icon name="history" size={20} /> Mark as past
        </button>
        <button type="button" disabled={pending || !currentCount}
          onClick={() => { if (window.confirm(`Mark all ${currentCount} current ${currentCount === 1 ? 'entry' : 'entries'} on “${listName}” as past? Use this at handover. Nobody is removed.`)) run(() => markPast(listId, 'all')); }}
          className="state-layer inline-flex h-10 items-center gap-1.5 rounded-full border border-outline-variant bg-surface px-4 text-label-lg font-semibold disabled:opacity-50">
          Mark all current as past…
        </button>
        {canCopyToAlumni && (
          <button type="button" disabled={pending || !chosen.length} onClick={() => run(() => copyToAlumni(listId, chosen.map((r) => r.id)))}
            className="state-layer inline-flex h-10 items-center gap-1.5 rounded-full border border-outline-variant bg-surface px-4 text-label-lg font-semibold disabled:opacity-50">
            <Icon name="school" size={20} /> Copy to Alumni
          </button>
        )}
        <button type="button" disabled={!rows.length} onClick={() => setResult({ ok: true, message: downloadCsv(chosen.length ? chosen : rows, listName, slug) })}
          className="state-layer inline-flex h-10 items-center gap-1.5 rounded-full border border-outline-variant bg-surface px-4 text-label-lg font-semibold disabled:opacity-50">
          <Icon name="download" size={20} /> {chosen.length ? `Export ${chosen.length} selected` : filtered ? 'Export shown' : 'Export CSV'}
        </button>
      </div>
      {pending && <p role="status" className="text-body-md text-on-surface-variant">Saving…</p>}
      {!pending && result && (result.ok
        ? <p role="status" className="flex items-center gap-1.5 text-body-md text-[#0b5a28]"><Icon name="check_circle" size={20} /> {result.message}</p>
        : <p role="alert" className="text-body-md text-error">{result.error}</p>)}

      {!rows.length ? (
        <p className="rounded-xl border border-dashed border-outline-variant bg-surface p-8 text-center text-body-lg text-on-surface-variant">
          {members.length ? 'Nobody matches. Clear the search or filters.' : 'Nobody on this list yet. Add a person above, or import a spreadsheet.'}
        </p>
      ) : groups ? (
        <div className="flex flex-col gap-6">
          {groups.map(([pos, list]) => (
            <section key={pos || NONE} aria-label={pos || 'No position'} className="flex flex-col gap-2">
              <h3 className="text-title-md font-semibold">{pos || 'No position'} <span className="font-normal text-on-surface-variant">({list.length})</span></h3>
              <Cards {...shared} rows={list} showPosition={false} />
              <div className="hidden overflow-x-auto rounded-xl border border-outline-variant bg-surface medium:block">
                <table className="w-full min-w-[52rem] text-left text-body-md">
                  {head(COLUMNS.filter((c) => c.key !== 'position'), false, list, `everyone under ${pos || 'No position'}`)}
                  <tbody><TableRows {...shared} rows={list} showPosition={false} /></tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      ) : (
        <>
          <Cards {...shared} rows={rows} />
          <div className="hidden overflow-x-auto rounded-xl border border-outline-variant bg-surface medium:block">
            <table className="w-full min-w-[52rem] text-left text-body-md">
              {head(COLUMNS, true)}
              <tbody><TableRows {...shared} rows={rows} /></tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
