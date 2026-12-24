'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { bulkOpportunityAction, saveOpportunityView } from './actions';

type Row = { id: string; title: string; type: string; status: string; sponsor: string | null; deadline: string | null; official_url: string | null; watch_enabled?: boolean; summary: string | null };
type Sort = { key: string; dir: 'asc' | 'desc' };
type View = { sort?: Sort[]; group?: string; columns?: string[]; filters?: Record<string, string>; presets?: Record<string, Record<string, string>> };
const COLS = ['title', 'type', 'status', 'sponsor', 'deadline', 'link', 'watch'] as const;
const LABEL: Record<string, string> = { title: 'Opportunity', type: 'Type', status: 'Status', sponsor: 'Sponsor', deadline: 'Deadline', link: 'Link', watch: 'Watch' };
const PRESET_FILTERS: Record<string, Record<string, string>> = {
  'Needs review': { status: 'suggested' }, Expired: { status: 'watching_next_cohort' }, 'Watch list': { watch: 'yes' }, 'Next cohort': { status: 'watching_next_cohort' },
};
const d10 = (v: string | null) => v?.slice(0, 10) ?? '';

export function OpportunityWorkbench({ rows, initial = {}, highlightId }: { rows: Row[]; initial?: View; highlightId?: string }) {
  const router = useRouter();
  const [sort, setSort] = useState<Sort[]>(initial.sort?.length ? initial.sort : [{ key: 'status', dir: 'asc' }, { key: 'deadline', dir: 'asc' }]);
  const [group, setGroup] = useState(initial.group ?? '');
  const [columns, setColumns] = useState<string[]>(initial.columns?.length ? initial.columns : [...COLS]);
  const [filters, setFilters] = useState<Record<string, string>>(initial.filters ?? { status: 'suggested' });
  const [presets, setPresets] = useState<Record<string, Record<string, string>>>(initial.presets ?? {});
  const [selected, setSelected] = useState<string[]>([]);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const visible = useMemo(() => rows.filter((r) => {
    if (filters.status && r.status !== filters.status) return false;
    if (filters.type && r.type !== filters.type) return false;
    if (filters.hasLink === 'yes' && !r.official_url) return false;
    if (filters.hasLink === 'no' && !!r.official_url) return false;
    if (filters.watch === 'yes' && r.status !== 'watching_next_cohort' && !r.watch_enabled) return false;
    if (filters.next === 'yes' && r.status !== 'watching_next_cohort') return false;
    if (filters.from && (!r.deadline || d10(r.deadline) < filters.from)) return false;
    if (filters.to && (!r.deadline || d10(r.deadline) > filters.to)) return false;
    return true;
  }).sort((a, b) => {
    for (const s of sort) {
      const value = (r: Row) => s.key === 'deadline' ? d10(r.deadline) : s.key === 'link' ? (r.official_url ? '1' : '0') : s.key === 'watch' ? (r.watch_enabled ? '1' : '0') : s.key === 'status' ? ({ suggested: '0-review', approved: '1-live', watching_next_cohort: '2-next', expired: '3-expired', rejected: '4-rejected' }[r.status] ?? r.status) : String((r as unknown as Record<string, unknown>)[s.key] ?? '').toLowerCase();
      const cmp = value(a).localeCompare(value(b), undefined, { numeric: true });
      if (cmp) return s.dir === 'asc' ? cmp : -cmp;
    }
    return 0;
  }), [rows, filters, sort]);

  const groups = useMemo(() => {
    if (!group) return [['All', visible] as const];
    const map = new Map<string, Row[]>();
    for (const r of visible) {
      const label = group === 'deadlineMonth' ? (r.deadline ? d10(r.deadline).slice(0, 7) : 'No deadline') : String((r as unknown as Record<string, unknown>)[group] ?? 'No sponsor');
      map.set(label, [...(map.get(label) ?? []), r]);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [group, visible]);

  const persist = async (next: Partial<View>) => {
    const value = { sort, group, columns, filters, presets, ...next };
    const res = await saveOpportunityView(value as Record<string, unknown>);
    if (!res.ok) setNotice(res.error ?? 'Could not save this view.');
  };
  const applyPreset = (name: string) => {
    const next = presets[name] ?? PRESET_FILTERS[name];
    if (next) { setFilters(next); void persist({ filters: next }); }
  };
  const sortBy = (key: string, additive: boolean) => {
    const existing = sort.find((s) => s.key === key);
    const next = additive
      ? existing ? sort.map((s) => s.key === key ? { ...s, dir: s.dir === 'asc' ? 'desc' as const : 'asc' as const } : s) : [...sort, { key, dir: 'asc' as const }]
      : [{ key, dir: existing?.dir === 'asc' ? 'desc' as const : 'asc' as const }];
    setSort(next); void persist({ sort: next });
  };
  const savePreset = () => {
    const name = window.prompt('Name this filter preset (for example Needs review):')?.trim();
    if (!name) return;
    const next = { ...presets, [name]: filters };
    setPresets(next); void persist({ presets: next });
  };
  const toggleColumn = (key: string) => {
    if (key === 'title') return;
    const next = columns.includes(key) ? columns.filter((c) => c !== key) : [...columns, key];
    setColumns(next); void persist({ columns: next });
  };
  const moveColumn = (key: string, offset: number) => {
    const i = columns.indexOf(key); const j = i + offset;
    if (i < 0 || j < 0 || j >= columns.length) return;
    const next = [...columns]; [next[i], next[j]] = [next[j], next[i]];
    setColumns(next); void persist({ columns: next });
  };
  const action = async (kind: string) => {
    if (!selected.length) return;
    if (kind === 'delete' && !window.confirm(`Soft delete these ${selected.length} opportunities? You can restore them for 30 days.`)) return;
    setBusy(true); setNotice('');
    const result = await bulkOpportunityAction(kind, selected);
    setBusy(false);
    if (!result.ok) { setNotice(result.error ?? 'The action failed.'); return; }
    setNotice(`${result.changed} opportunities updated.`); setSelected([]); router.refresh();
  };
  const open = (id: string) => router.push(`/backoffice/scholarships?tab=all&open=${id}#opp-${id}`);
  const changeFilter = (key: string, value: string) => { const next = { ...filters, [key]: value }; setFilters(next); };

  return <div className="flex flex-col gap-3" onKeyDown={(e) => {
    if (!['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) return;
    const target = e.target as HTMLElement;
    if (target.matches('input,select,textarea,button')) return;
    const el = target.closest('[data-opp-row]') as HTMLElement | null;
    if (!el) return;
    const index = Number(el.dataset.index ?? 0);
    if (e.key === 'Enter') { e.preventDefault(); open(visible[index]?.id); }
    if (e.key === ' ') { e.preventDefault(); const id = visible[index]?.id; if (id) setSelected((s) => s.includes(id) ? s.filter((x) => x !== id) : [...s, id]); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const next = Math.max(0, Math.min(visible.length - 1, index + (e.key === 'ArrowDown' ? 1 : -1))); document.querySelector<HTMLElement>(`[data-index="${next}"]`)?.focus(); }
  }}>
    <div className="grid gap-3 rounded-bo-xl bg-bo-surface-muted p-4 medium:grid-cols-4">
      <label className="flex flex-col gap-1 text-bo-small font-semibold">Status<select value={filters.status ?? ''} onChange={(e) => changeFilter('status', e.target.value)} className="min-h-11 rounded-bo-md border border-bo-line bg-bo-surface px-2"><option value="">Any</option><option value="suggested">To review</option><option value="approved">Live</option><option value="expired">Expired</option><option value="watching_next_cohort">Watching next cohort</option></select></label>
      <label className="flex flex-col gap-1 text-bo-small font-semibold">Type<select value={filters.type ?? ''} onChange={(e) => changeFilter('type', e.target.value)} className="min-h-11 rounded-bo-md border border-bo-line bg-bo-surface px-2"><option value="">Any</option>{['scholarship', 'internship', 'fellowship', 'grant'].map((x) => <option key={x}>{x}</option>)}</select></label>
      <label className="flex flex-col gap-1 text-bo-small font-semibold">Has link<select value={filters.hasLink ?? ''} onChange={(e) => changeFilter('hasLink', e.target.value)} className="min-h-11 rounded-bo-md border border-bo-line bg-bo-surface px-2"><option value="">Any</option><option value="yes">Yes</option><option value="no">No</option></select></label>
      <label className="flex flex-col gap-1 text-bo-small font-semibold">Watch list<select value={filters.watch ?? ''} onChange={(e) => changeFilter('watch', e.target.value)} className="min-h-11 rounded-bo-md border border-bo-line bg-bo-surface px-2"><option value="">Any</option><option value="yes">On watch list</option></select></label>
      <label className="flex flex-col gap-1 text-bo-small font-semibold">Deadline from<input type="date" value={filters.from ?? ''} onChange={(e) => changeFilter('from', e.target.value)} className="min-h-11 rounded-bo-md border border-bo-line bg-bo-surface px-2" /></label>
      <label className="flex flex-col gap-1 text-bo-small font-semibold">Deadline to<input type="date" value={filters.to ?? ''} onChange={(e) => changeFilter('to', e.target.value)} className="min-h-11 rounded-bo-md border border-bo-line bg-bo-surface px-2" /></label>
      <label className="flex flex-col gap-1 text-bo-small font-semibold">Sort by<select value={sort[0]?.key ?? 'status'} onChange={(e) => sortBy(e.target.value, false)} className="min-h-11 rounded-bo-md border border-bo-line bg-bo-surface px-2">{COLS.map((c) => <option key={c} value={c}>{LABEL[c]}</option>)}</select></label>
      <button type="button" onClick={() => { const first = sort[0] ?? { key: 'status', dir: 'asc' as const }; const next = [{ ...first, dir: first.dir === 'asc' ? 'desc' as const : 'asc' as const }, ...sort.slice(1)]; setSort(next); void persist({ sort: next }); }} className="self-end min-h-11 rounded-bo-pill border border-bo-line bg-bo-surface px-3 font-semibold">{sort[0]?.dir === 'desc' ? 'Descending' : 'Ascending'}</button>
      <label className="hidden flex-col gap-1 text-bo-small font-semibold medium:flex">Group by<select value={group} onChange={(e) => { setGroup(e.target.value); void persist({ group: e.target.value }); }} className="min-h-11 rounded-bo-md border border-bo-line bg-bo-surface px-2"><option value="">No groups</option><option value="type">Type</option><option value="status">Status</option><option value="deadlineMonth">Deadline month</option><option value="sponsor">Sponsor</option></select></label>
      <div className="flex flex-wrap items-end gap-2"><button type="button" onClick={savePreset} className="min-h-11 rounded-bo-pill border border-bo-line bg-bo-surface px-3 font-semibold">Save preset</button><button type="button" onClick={() => { setFilters({}); void persist({ filters: {} }); }} className="min-h-11 px-3 font-semibold underline">Clear</button></div>
    </div>
    <div className="flex flex-wrap gap-2">{Object.keys({ ...PRESET_FILTERS, ...presets }).map((name) => <button key={name} type="button" onClick={() => applyPreset(name)} className="min-h-10 rounded-bo-pill border border-bo-line px-3 text-bo-small font-semibold">{name}</button>)}</div>
    <details className="hidden rounded-bo-md border border-bo-line p-3 medium:block"><summary className="cursor-pointer font-semibold">Show, hide and reorder columns</summary><div className="mt-2 flex flex-wrap gap-3">{columns.map((c, i) => <span key={c} className="flex items-center gap-1 text-bo-small"><label className="flex items-center gap-2"><input type="checkbox" checked={columns.includes(c)} disabled={c === 'title'} onChange={() => toggleColumn(c)} className="size-4 accent-bo-brand" />{LABEL[c]}</label><button type="button" aria-label={`Move ${LABEL[c]} left`} disabled={i === 0 || c === 'title'} onClick={() => moveColumn(c, -1)} className="px-1 disabled:opacity-40">←</button><button type="button" aria-label={`Move ${LABEL[c]} right`} disabled={i === columns.length - 1 || c === 'title'} onClick={() => moveColumn(c, 1)} className="px-1 disabled:opacity-40">→</button></span>)}{COLS.filter((c) => !columns.includes(c)).map((c) => <label key={c} className="flex items-center gap-2 text-bo-small"><input type="checkbox" onChange={() => toggleColumn(c)} className="size-4 accent-bo-brand" />{LABEL[c]}</label>)}</div></details>
    {selected.length > 0 && <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-bo-xl border border-bo-line bg-bo-surface p-3 shadow-bo-card"><strong>{selected.length} selected</strong>{(['approve', 'review', 'watch', 'expire', 'delete'] as const).map((k) => <button key={k} type="button" disabled={busy} onClick={() => void action(k)} className="min-h-10 rounded-bo-pill border border-bo-line px-3 font-semibold disabled:opacity-50">{k === 'approve' ? 'Approve' : k === 'review' ? 'Move to To review' : k === 'watch' ? 'Move to Watch list' : k === 'expire' ? 'Expire' : 'Delete'}</button>)}<button type="button" onClick={() => setSelected([])} className="ml-auto min-h-10 px-3 underline">Clear selection</button></div>}
    {notice && <p role="status" className="text-bo-body text-bo-ink-muted">{notice}</p>}
    <p className="text-bo-small text-bo-ink-muted">{visible.length} opportunities. Shift-click a header to add a second sort. Keyboard: ↑ ↓ move, Space select, Enter open details.</p>
    {groups.map(([name, items]) => <section key={name} className="overflow-hidden rounded-bo-xl border border-bo-line bg-bo-surface"><h3 className="hidden border-b border-bo-line bg-bo-surface-muted medium:block"><button type="button" onClick={() => setCollapsed((c) => c.includes(name) ? c.filter((x) => x !== name) : [...c, name])} className="flex min-h-12 w-full items-center justify-between px-4 text-left font-semibold">{name} <span>{items.length} · {collapsed.includes(name) ? 'Expand' : 'Collapse'}</span></button></h3>{!collapsed.includes(name) && <>
      <div className="hidden overflow-x-auto medium:block"><table className="w-full text-left text-bo-body"><thead><tr>{columns.map((c) => <th key={c} className="border-b border-bo-line p-3"><button type="button" onClick={(e) => sortBy(c, e.shiftKey)} className="font-semibold underline decoration-dotted underline-offset-4">{LABEL[c]}{sort.find((s) => s.key === c) ? sort.find((s) => s.key === c)!.dir === 'asc' ? ' ↑' : ' ↓' : ''}</button></th>)}</tr></thead><tbody>{items.map((r) => { const i = visible.findIndex((x) => x.id === r.id); return <tr key={r.id} data-opp-row data-index={i} tabIndex={0} onClick={() => open(r.id)} className={`cursor-pointer border-b border-bo-line outline-none focus:bg-bo-brand-tint ${selected.includes(r.id) || highlightId === r.id ? 'bg-bo-brand-tint/50' : ''}`}><td className="p-3"><input type="checkbox" checked={selected.includes(r.id)} onClick={(e) => e.stopPropagation()} onChange={() => setSelected((s) => s.includes(r.id) ? s.filter((x) => x !== r.id) : [...s, r.id])} aria-label={`Select ${r.title}`} className="mr-3 size-4 accent-bo-brand" />{columns.includes('title') && <span className="font-semibold">{r.title}</span>}</td>{columns.filter((c) => c !== 'title').map((c) => <td key={c} className="p-3">{c === 'type' ? r.type : c === 'status' ? r.status === 'suggested' ? 'To review' : r.status === 'approved' ? 'Live' : r.status === 'watching_next_cohort' ? 'Next cohort' : r.status : c === 'sponsor' ? r.sponsor ?? '—' : c === 'deadline' ? r.deadline ?? '—' : c === 'link' ? r.official_url ? 'Yes' : 'No' : r.watch_enabled ? 'Yes' : 'No'}</td>)}</tr>; })}</tbody></table></div>
      <ul className="flex flex-col medium:hidden">{items.map((r) => <li key={r.id} className={`border-b border-bo-line p-4 ${highlightId === r.id ? 'bg-bo-brand-tint/50' : ''}`}><div className="flex items-start gap-3"><input type="checkbox" checked={selected.includes(r.id)} onChange={() => setSelected((s) => s.includes(r.id) ? s.filter((x) => x !== r.id) : [...s, r.id])} className="mt-1 size-5 accent-bo-brand" /><button type="button" onClick={() => open(r.id)} className="flex min-w-0 flex-1 flex-col gap-1 text-left"><strong>{r.title}</strong><span className="text-bo-small text-bo-ink-muted">{r.type} · {r.status} · {r.sponsor ?? 'No sponsor'} · {r.deadline ?? 'No deadline'}</span><span className="text-bo-small text-bo-brand-strong underline">Open details</span></button></div></li>)}</ul>
    </>}</section>)}
  </div>;
}
