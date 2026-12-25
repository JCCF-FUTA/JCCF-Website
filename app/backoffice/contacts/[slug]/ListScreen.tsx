'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { cn } from '@/lib/cn';
import { csvRow } from '@/lib/csv';
import { Icon } from '@/components/ui/Icon';
import type { Member } from '@/lib/lists/data';
import { cell, exportColumns } from '@/lib/lists/templates';
import { DeleteDialog, RemoveDialog } from '../Danger';
import { copyEntriesToAlumni, noteListExport, type ActionResult } from '../list-actions';
import { closeModal, Modal } from '../Modal';
import { BulkChangeDialog } from './BulkChange';
import { EntryDialog, type EntryMode } from './EntryDialog';
import { AlumniSpreadsheet } from '../AlumniSpreadsheet';
import { ExportDialog } from './ExportDialog';
import { MembersTable } from './MembersTable';
import { CurrentView, GenerationsView, GridView, OfficeView, PastView } from './SeatViews';
import { entryLabel, UI, type ScreenOptions, type ScreenUI, type Snack } from './shared';

type View = { key: string; label: string };
const COMMITTEE: View[] = [{ key: 'current', label: 'Current' }, { key: 'past', label: 'Past' }, { key: 'everyone', label: 'Everyone' }];
export const VIEWS: Record<string, View[]> = {
  'committee-of-presidents': COMMITTEE,
  'committee-of-general-secretaries': COMMITTEE,
  'jccf-unit-assistants': COMMITTEE,
  'household-executives': [{ key: 'generations', label: 'By generation' }, { key: 'offices', label: 'By office' }, { key: 'grid', label: 'Grid' }, { key: 'everyone', label: 'Everyone' }],
};

/** Lists whose people can be copied to Alumni with the positions they held. */
/** Lists shown on the public Leadership page (the current session's people). */
const PUBLIC = new Set(['household-executives', 'jccf-unit-assistants']);
const TO_ALUMNI = new Set(['committee-of-presidents', 'committee-of-general-secretaries', 'household-executives', 'jccf-unit-assistants']);

const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date());

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const barButton = 'state-layer inline-flex h-11 shrink-0 items-center gap-1.5 rounded-bo-pill border border-bo-line bg-bo-surface px-4 text-bo-nav font-semibold text-bo-ink disabled:opacity-50';

/**
 * One list screen: its views (tabs), “Add person”, and the selection bar that appears at the bottom when
 * anyone is ticked. Ticks are kept across views and pages until cleared.
 */
export function ListScreen({ o, members, view }: { o: ScreenOptions; members: Member[]; view: string }) {
  const views = VIEWS[o.slug] ?? [];
  const active = views.find((v) => v.key === view)?.key ?? views[0]?.key ?? 'everyone';
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [entry, setEntry] = useState<EntryMode | null>(null);
  const [exporting, setExporting] = useState<'household' | 'csv' | null>(null);
  const [danger, setDanger] = useState<'remove' | 'delete' | null>(null);
  const [bulk, setBulk] = useState(false);
  const [snack, setSnack] = useState<Snack | null>(null);
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Entries that went away (removed elsewhere, or after a save) drop out of the selection.
  useEffect(() => {
    setSelected((s) => {
      const live = new Set(members.map((m) => m.id));
      const next = new Set([...s].filter((id) => live.has(id)));
      return next.size === s.size ? s : next;
    });
  }, [members]);

  const say = useCallback((r: ActionResult | Snack) => {
    const s: Snack = 'tone' in r ? r : r.ok ? { tone: 'ok', text: r.message } : { tone: 'error', text: r.error };
    setSnack(s);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSnack(null), s.undo ? 10000 : 6000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  const ui: ScreenUI = useMemo(() => ({
    o, members, selected,
    toggle: (id) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }),
    select: (ids, on) => setSelected((s) => { const n = new Set(s); for (const id of ids) { if (on) n.add(id); else n.delete(id); } return n; }),
    add: (prefill) => setEntry({ kind: 'add', prefill }),
    edit: (m) => setEntry({ kind: 'edit', member: m }),
    say,
  }), [o, members, selected, say]);

  const chosen = members.filter((m) => selected.has(m.id));
  // “Change selected” needs something a whole group can share: a session, fellowship, position or current/past.
  const canBulk = o.rule.usesSession || o.rule.usesFellowship || (o.rule.usesPosition && !o.rule.fixedPosition) || !!o.rule.ownCurrentFlag;
  const n = chosen.length;

  function copyToAlumni() {
    start(async () => {
      const r = await copyEntriesToAlumni(chosen.map((m) => m.id)).catch(() => ({ ok: false as const, error: 'That didn’t reach the server. Try again.' }));
      say(r);
      if (r.ok) setSelected(new Set());
    });
  }

  return (
    <UI.Provider value={ui}>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setEntry({ kind: 'add' })}
            className="state-layer inline-flex h-11 items-center gap-1.5 rounded-bo-pill bg-bo-ink px-4 text-bo-nav font-semibold text-bo-on-ink">
            <Icon name="person_add" size={20} /> Add person
          </button>
          <Link href={`/backoffice/contacts/${o.slug}/import`} className={barButton}>
            <Icon name="upload" size={20} /> Import spreadsheet
          </Link>
          {o.slug === 'household-executives' && (
            <button type="button" onClick={() => setExporting('household')} className={barButton}>
              <Icon name="download" size={20} /> Export
            </button>
          )}
        </div>

        {views.length > 0 && (
          <nav aria-label="Views" className="-mx-4 overflow-x-auto px-4 medium:mx-0 medium:px-0">
            <ul className="flex min-w-max gap-1 border-b border-bo-line">
              {views.map((v) => (
                <li key={v.key}>
                  <Link href={`/backoffice/contacts/${o.slug}?view=${v.key}`} scroll={false} aria-current={v.key === active ? 'page' : undefined}
                    className={cn('state-layer -mb-px inline-flex h-12 items-center border-b-2 px-4 text-bo-nav font-semibold',
                      v.key === active ? 'border-bo-ink text-bo-brand-strong' : 'border-transparent text-bo-ink-muted hover:text-bo-ink',
                      v.key === 'grid' && 'hidden expanded:inline-flex')}>
                    {v.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}

        {active === 'current' && <CurrentView />}
        {active === 'past' && <PastView />}
        {active === 'generations' && <GenerationsView />}
        {active === 'offices' && <OfficeView />}
        {active === 'grid' && <GridView />}
        {active === 'everyone' && (o.slug === 'alumni'
          ? <AlumniSpreadsheet members={members} fellowships={o.fellowships.map((f) => ({ id: f.id, name: f.name }))} />
          : <MembersTable groupBy={o.slug === 'school-officials' ? 'status' : null} />)}

        {n > 0 && (
          <div role="region" aria-label="Selected people"
            className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 -mx-4 flex min-[48rem]:bottom-0 flex-wrap items-center gap-2 border-t border-bo-line bg-bo-surface-muted px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-bo-pop medium:mx-0 medium:rounded-bo-xl medium:border medium:pb-3">
            <span className="mr-auto text-bo-body" aria-live="polite"><strong className="tabular-nums">{n}</strong> selected</span>
            {canBulk && <button type="button" onClick={() => setBulk(true)} className={barButton}><Icon name="edit" size={20} /> Change selected</button>}
            <button type="button" onClick={() => setDanger('remove')} className={barButton}><Icon name="person_remove" size={20} /> Remove from this list</button>
            <button type="button" onClick={() => setDanger('delete')} className={cn(barButton, 'border-bo-danger text-bo-danger')}><Icon name="delete" size={20} /> Delete person completely</button>
            <button type="button" onClick={() => setExporting('csv')} className={barButton}><Icon name="download" size={20} /> Export CSV</button>
            {TO_ALUMNI.has(o.slug) && (
              <button type="button" disabled={pending} onClick={copyToAlumni} className={barButton}><Icon name="school" size={20} /> Copy to Alumni</button>
            )}
            <button type="button" onClick={() => setSelected(new Set())} className="state-layer inline-flex h-11 items-center rounded-bo-pill px-3 text-bo-nav font-semibold text-bo-brand-strong">Clear</button>
          </div>
        )}
      </div>

      {snack && (
        <div role={snack.tone === 'error' ? 'alert' : 'status'}
          className={cn('fixed inset-x-4 z-50 mx-auto flex max-w-lg items-center gap-3 rounded-bo-md px-4 py-3 text-bo-body shadow-bo-pop',
            n > 0 ? 'bottom-28 medium:bottom-24' : 'bottom-4',
            snack.tone === 'error' ? 'bg-bo-danger-tint text-bo-danger' : 'bg-bo-ink text-bo-on-ink')}>
          <Icon name={snack.tone === 'error' ? 'error' : 'check_circle'} size={20} className="shrink-0" />
          <span className="flex-1">{snack.text}</span>
          {snack.undo && (
            <button type="button" onClick={() => { const u = snack.undo!; setSnack(null); void u(); }}
              className="state-layer inline-flex h-11 items-center rounded-bo-pill px-3 font-semibold text-bo-on-ink underline">Undo</button>
          )}
          <button type="button" onClick={() => setSnack(null)} aria-label="Dismiss" className="state-layer inline-flex size-11 items-center justify-center rounded-bo-pill"><Icon name="close" size={20} /></button>
        </div>
      )}

      {entry && <EntryDialog o={o} mode={entry} onClose={() => setEntry(null)} onSaved={(text) => say({ tone: 'ok', text })} />}
      {bulk && <BulkChangeDialog o={o} chosen={chosen} onClose={() => setBulk(false)} say={say} onDone={() => setSelected(new Set())} />}
      {danger === 'remove' && (
        <RemoveDialog entries={chosen.map((m) => ({ id: m.id, label: entryLabel(m, o.slug) }))} listName={o.listName}
          onPublic={PUBLIC.has(o.slug) ? chosen.filter((m) => m.isCurrent).length : 0}
          onClose={() => setDanger(null)} say={say} onDone={() => setSelected(new Set())} />
      )}
      {danger === 'delete' && (
        <DeleteDialog contactIds={[...new Set(chosen.map((m) => m.contactId))]} onClose={() => setDanger(null)} say={say} onDone={() => setSelected(new Set())} />
      )}
      {exporting === 'household' && <ExportDialog o={o} onClose={() => setExporting(null)} />}
      {exporting === 'csv' && <CsvExport o={o} chosen={chosen} onClose={() => setExporting(null)} say={say} />}
    </UI.Provider>
  );
}

/** The selection bar’s “Export CSV”: the list’s own columns; contact details only when ticked. Recorded. */
function CsvExport({ o, chosen, onClose, say }: { o: ScreenOptions; chosen: Member[]; onClose: () => void; say: ScreenUI['say'] }) {
  const [contact, setContact] = useState(false);
  const cols = exportColumns(o.slug, contact);
  async function go(el: HTMLElement) {
    const lines = [cols.join(','), ...chosen.map((m) => csvRow(cols.map((c) => cell(m, c))))];
    download(`JCCF-${o.listName.replace(/[^A-Za-z0-9]+/g, '-')}-${today()}.csv`, lines.join('\r\n'));
    closeModal(el);
    const r = await noteListExport(o.slug, chosen.length, contact).catch(() => null);
    say(r && !r.ok ? r : { tone: 'ok', text: `Downloaded ${people(chosen.length)} from ${o.listName}.` });
  }
  return (
    <Modal title={`Export ${people(chosen.length)} as CSV`} onClose={onClose}>
      <label className="flex cursor-pointer gap-3 rounded-bo-md border border-bo-line p-3">
        <input type="checkbox" checked={contact} onChange={(e) => setContact(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-bo-brand" />
        <span className="flex flex-col">
          <span className="text-bo-body font-semibold">Include email, phone and birthday</span>
          <span className="text-bo-body text-bo-ink-muted">{contact ? 'Keep the file private and delete it when you’re done.' : 'Off: the file has names and positions only.'}</span>
        </span>
      </label>
      <p className="text-bo-body text-bo-ink-muted">Columns: {cols.join(', ')}. The export is noted in the change history.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={(e) => void go(e.currentTarget)} className="state-layer inline-flex h-11 items-center gap-1.5 rounded-bo-pill bg-bo-ink px-5 text-bo-nav font-semibold text-bo-on-ink">
          <Icon name="download" size={20} /> Download
        </button>
        <button type="button" onClick={(e) => closeModal(e.currentTarget)} className="state-layer inline-flex h-11 items-center rounded-bo-pill px-5 text-bo-nav font-semibold text-bo-brand-strong">Cancel</button>
      </div>
    </Modal>
  );
}
