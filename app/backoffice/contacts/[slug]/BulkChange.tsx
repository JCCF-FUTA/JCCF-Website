'use client';

import { useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { LIMITS } from '@/lib/contacts/fields';
import { HOUSEHOLD } from '@/lib/lists/catalog';
import type { Member } from '@/lib/lists/data';
import type { BulkChange } from '@/lib/lists/members';
import { field } from '../Fields';
import { changeSelected } from '../list-actions';
import { closeModal, Modal } from '../Modal';
import type { ScreenUI, ScreenOptions } from './shared';

const KEEP = '__keep__';
const NONE = '__none__';
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

/**
 * “Change selected”: one change for every ticked person on this list: the session, the fellowship, the
 * position or current/past (only what this list records). Every field starts at “Leave as it is”.
 * Seats are checked one by one and nobody is replaced: anyone whose new seat is taken is skipped and named.
 */
export function BulkChangeDialog({ o, chosen, onClose, say, onDone }: { o: ScreenOptions; chosen: Member[]; onClose: () => void; say: ScreenUI['say']; onDone: () => void }) {
  const r = o.rule;
  const [session, setSession] = useState(KEEP);
  const [fellowship, setFellowship] = useState(KEEP);
  const [position, setPosition] = useState('');
  const [current, setCurrent] = useState(KEEP);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [skipped, setSkipped] = useState<{ name: string; why: string }[] | null>(null);
  const ref = useRef<HTMLFormElement>(null);

  const change: BulkChange = {};
  if (r.usesSession && session !== KEEP) change.sessionId = session === NONE ? null : session;
  if (r.usesFellowship && fellowship !== KEEP) change.fellowshipId = fellowship === NONE ? null : fellowship;
  if (r.usesPosition && !r.fixedPosition && position.trim()) change.position = position.trim();
  if (r.ownCurrentFlag && current !== KEEP) change.isCurrent = current === 'current';
  const picked = Object.keys(change).length > 0;

  const fellowshipOptions = [...o.fellowships, ...(r.seatBy === 'fellowship' ? [{ id: HOUSEHOLD.id, short: 'JCCF', name: `${HOUSEHOLD.name} (not a fellowship seat)` }] : [])];
  const seatNote = r.seatBy === 'fellowship' ? `one ${r.holder} per fellowship per session`
    : r.seatBy === 'office' ? 'one person per office per session'
    : r.seatBy === 'unit' ? 'one assistant per unit per session'
    : r.seatBy === 'position' ? 'one current holder per position' : null;

  async function submit() {
    if (!picked) { setError('Choose at least one thing to change.'); return; }
    setError('');
    setPending(true);
    try {
      const res = await changeSelected(o.slug, chosen.map((m) => m.id), change);
      if (!res.ok) { setError(res.error); return; }
      say({ tone: 'ok', text: res.message });
      if (res.skipped.length) { setSkipped(res.skipped); onDone(); }
      else { closeModal(ref.current); onDone(); }
    } catch {
      setError('That didn’t reach the server. Check your connection and try again.');
    } finally {
      setPending(false);
    }
  }

  if (skipped) {
    return (
      <Modal title={`${people(skipped.length)} not changed`} onClose={onClose}>
        <p className="text-body-md">The others were changed. These were left as they were; use Change on each to settle them.</p>
        <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto text-body-md">
          {skipped.map((s, i) => (
            <li key={i} className="rounded-lg bg-surface-container p-3"><span className="font-semibold">{s.name}</span>: {s.why}.</li>
          ))}
        </ul>
        <div>
          <button type="button" onClick={(e) => closeModal(e.currentTarget)} className="state-layer inline-flex h-11 items-center rounded-full bg-primary px-5 text-label-lg font-semibold text-on-primary">Done</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={`Change ${people(chosen.length)}`} onClose={onClose}>
      <form ref={ref} onSubmit={(e) => { e.preventDefault(); void submit(); }} className="flex flex-col gap-4" noValidate>
        <p className="text-body-md text-on-surface-variant">Only what you choose changes; everything else stays as each person has it.</p>
        {r.usesSession && (
          <label className="flex flex-col gap-1.5">
            <span className="text-label-lg font-semibold">Session</span>
            <select value={session} onChange={(e) => setSession(e.target.value)} className={field}>
              <option value={KEEP}>Leave as it is</option>
              {o.sessions.map((s) => <option key={s.id} value={s.id}>{s.label} · {s.generation}{s.isCurrent ? ' (current)' : ''}</option>)}
              {!r.seatBy && <option value={NONE}>No session</option>}
            </select>
          </label>
        )}
        {r.usesFellowship && (
          <label className="flex flex-col gap-1.5">
            <span className="text-label-lg font-semibold">Fellowship</span>
            <select value={fellowship} onChange={(e) => setFellowship(e.target.value)} className={field}>
              <option value={KEEP}>Leave as it is</option>
              {fellowshipOptions.map((f) => <option key={f.id} value={f.id}>{f.short === f.name ? f.name : `${f.short} · ${f.name}`}</option>)}
              {r.seatBy !== 'fellowship' && <option value={NONE}>No fellowship</option>}
            </select>
          </label>
        )}
        {r.usesPosition && !r.fixedPosition && (
          <label className="flex flex-col gap-1.5">
            <span className="text-label-lg font-semibold">{o.slug === 'alumni' ? 'Position held' : 'Position'} <span className="font-normal text-on-surface-variant">(leave empty to keep)</span></span>
            <input value={position} onChange={(e) => setPosition(e.target.value)} list={`${o.slug}-bulk-positions`} maxLength={LIMITS.position} autoComplete="off" className={field} />
            <datalist id={`${o.slug}-bulk-positions`}>{o.positions.map((p) => <option key={p} value={p} />)}</datalist>
          </label>
        )}
        {r.ownCurrentFlag && (
          <label className="flex flex-col gap-1.5">
            <span className="text-label-lg font-semibold">{o.slug === 'school-officials' ? 'Holds the position now' : 'Current or past'}</span>
            <select value={current} onChange={(e) => setCurrent(e.target.value)} className={field}>
              <option value={KEEP}>Leave as it is</option>
              <option value="current">Current</option>
              <option value="past">Past</option>
            </select>
          </label>
        )}
        {seatNote && (
          <p className="flex gap-2 text-body-sm text-on-surface-variant">
            <Icon name="info" size={16} className="mt-0.5 shrink-0" />
            This list has {seatNote}. Anyone whose new seat is already taken is skipped and listed; nobody is replaced.
          </p>
        )}
        {error && <p role="alert" className="text-body-md text-error">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button disabled={pending || !picked}
            className="state-layer inline-flex h-11 items-center gap-1.5 rounded-full bg-primary px-5 text-label-lg font-semibold text-on-primary disabled:opacity-50">
            <Icon name={pending ? 'progress_activity' : 'check'} size={20} className={pending ? 'animate-spin' : undefined} />
            Change {people(chosen.length)}
          </button>
          <button type="button" onClick={(e) => closeModal(e.currentTarget)}
            className="state-layer inline-flex h-11 items-center rounded-full px-5 text-label-lg font-semibold text-primary">Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
