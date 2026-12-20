'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import { HOUSEHOLD } from '@/lib/lists/catalog';
import type { Member } from '@/lib/lists/data';
import type { EntryInput } from '@/lib/lists/members';
import { StatusPill } from '../../ui';
import { field } from '../Fields';
import { PhotoControls } from './Photo';
import { Avatar, ChangeButton, EmptySeat, PersonLink, sessionHeading, Tick, useUI, type ScreenOptions, type SessionOpt } from './shared';

/**
 * The seat views for the four lists with seats: the Committees (a seat per fellowship), the Household
 * Executives (per office) and the Unit Assistants (per unit), each per session.
 */

type Seat = { id: string; label: string; long?: string };

export function seatsOf(o: ScreenOptions): Seat[] {
  switch (o.rule.seatBy) {
    case 'fellowship': return o.fellowships.map((f) => ({ id: f.id, label: f.short, long: f.short === f.name ? undefined : f.name }));
    case 'office': return o.offices;
    case 'unit': return o.units;
    default: return [];
  }
}
const seatIdOf = (o: ScreenOptions, m: Member) => (o.rule.seatBy === 'fellowship' ? m.fellowshipId : o.rule.seatBy === 'office' ? m.officeId : m.unitId);
function prefill(o: ScreenOptions, sessionId: string, seatId: string): EntryInput {
  const key = o.rule.seatBy === 'fellowship' ? 'fellowshipId' : o.rule.seatBy === 'office' ? 'officeId' : 'unitId';
  return { sessionId, [key]: seatId };
}
const seatWord = (o: ScreenOptions) => (o.rule.seatBy === 'fellowship' ? 'fellowship' : o.rule.seatBy === 'office' ? 'office' : 'unit');

/** One person in a seat: tick, (photo), name, fellowship, Change. */
function Holder({ m, photos, clash }: { m: Member; photos?: boolean; clash?: boolean }) {
  const { o } = useUI();
  return (
    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
      <Tick m={m} />
      {photos && <Avatar m={m} size={40} />}
      <span className="flex min-w-0 flex-col">
        <PersonLink m={m} />
        {o.rule.seatBy !== 'fellowship' && m.fellowship && <span className="text-bo-small text-bo-ink-muted">{m.fellowship}</span>}
      </span>
      {clash && <StatusPill tone="warn">More than one person</StatusPill>}
      <span className="ml-auto"><ChangeButton m={m} /></span>
    </span>
  );
}

function useBySeat(sessionId: string | null) {
  const { o, members } = useUI();
  return useMemo(() => {
    const map = new Map<string, Member[]>();
    for (const m of members) {
      if (m.sessionId !== sessionId) continue;
      const k = seatIdOf(o, m) ?? '';
      map.set(k, [...(map.get(k) ?? []), m]);
    }
    return map;
  }, [o, members, sessionId]);
}

const filledCount = (seats: Seat[], by: Map<string, Member[]>) => seats.filter((s) => by.get(s.id)?.length).length;

/** Every seat for one session: who holds it, or “Empty — Add”. */
function Checklist({ sessionId }: { sessionId: string }) {
  const { o } = useUI();
  const seats = seatsOf(o);
  const by = useBySeat(sessionId);
  const household = by.get(HOUSEHOLD.id) ?? [];
  // No seat chosen, or one this checklist doesn't know (a fellowship no longer listed): shown, never hidden.
  const unmatched = [...by].filter(([k]) => k !== HOUSEHOLD.id && !seats.some((x) => x.id === k)).flatMap(([, v]) => v);
  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col divide-y divide-bo-line rounded-bo-md border border-bo-line bg-bo-surface">
        {seats.map((s) => {
          const holders = by.get(s.id) ?? [];
          return (
            <li key={s.id} className="flex flex-col gap-2 px-3 py-2 medium:flex-row medium:items-center medium:gap-4">
              <span className="flex min-h-11 shrink-0 items-center gap-2 medium:w-56">
                <Icon name={holders.length ? 'check_circle' : 'radio_button_unchecked'} size={20} className={holders.length ? 'text-bo-success' : 'text-bo-ink-muted'} />
                <span className="flex flex-col">
                  <span className="font-semibold">{s.label}</span>
                  {s.long && <span className="text-bo-small text-bo-ink-muted">{s.long}</span>}
                </span>
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-2 pl-7 medium:pl-0">
                {holders.length
                  ? holders.map((m) => <Holder key={m.id} m={m} clash={holders.length > 1} />)
                  : <EmptySeat label={`${s.label}`} prefill={prefill(o, sessionId, s.id)} />}
              </span>
            </li>
          );
        })}
      </ul>
      {household.length > 0 && (
        <section className="flex flex-col gap-2">
          <h4 className="text-bo-body-strong font-semibold">From the Household Executive (no fellowship seat)</h4>
          <ul className="flex flex-col divide-y divide-bo-line rounded-bo-md border border-bo-line bg-bo-surface px-3">
            {household.map((m) => <li key={m.id} className="flex py-2"><Holder m={m} /></li>)}
          </ul>
        </section>
      )}
      {unmatched.length > 0 && (
        <section className="flex flex-col gap-2">
          <h4 className="text-bo-body-strong font-semibold">Not matched to a {seatWord(o)}</h4>
          <p className="text-bo-body text-bo-ink-muted">Use Change to choose their {seatWord(o)}. Until then they don’t show in a seat above.</p>
          <ul className="flex flex-col divide-y divide-bo-line rounded-bo-md border border-bo-line bg-bo-surface px-3">
            {unmatched.map((m) => <li key={m.id} className="flex py-2"><Holder m={m} /></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}

function NoSession() {
  return (
    <p className="rounded-bo-md border border-dashed border-bo-line bg-bo-surface p-8 text-center text-bo-body text-bo-ink-muted">
      There’s no current session yet. Start one from the <Link href="/backoffice/contacts" className="font-semibold text-bo-brand-strong">lists home</Link>.
    </p>
  );
}

/** “Current”: the current session’s checklist, with how many seats are filled. */
export function CurrentView() {
  const { o } = useUI();
  const session = o.sessions.find((s) => s.isCurrent);
  const by = useBySeat(session?.id ?? null);
  if (!session) return <NoSession />;
  const seats = seatsOf(o);
  return (
    <section className="flex flex-col gap-3" aria-label={`Current session, ${session.label}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-bo-title-lg font-semibold">{session.label} <span className="font-normal text-bo-ink-muted">· {sessionHeading(session)}</span></h2>
        <p className="text-bo-body font-semibold tabular-nums">{filledCount(seats, by)} of {seats.length} filled</p>
      </div>
      <Checklist sessionId={session.id} />
    </section>
  );
}

function SessionSummary({ s }: { s: SessionOpt }) {
  const { o } = useUI();
  const by = useBySeat(s.id);
  const seats = seatsOf(o);
  return <span className="text-bo-ink-muted">{filledCount(seats, by)} of {seats.length} filled</span>;
}

/** “Past”: by session (each a checklist), or one seat’s holders over the years. */
export function PastView() {
  const { o, members } = useUI();
  const [mode, setMode] = useState<'session' | 'seat'>('session');
  const past = o.sessions.filter((s) => !s.isCurrent);
  const seats = seatsOf(o);
  const [seat, setSeat] = useState(seats[0]?.id ?? '');
  const noSession = members.filter((m) => !m.sessionId);
  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">Show past holders</legend>
        {(['session', 'seat'] as const).map((k) => (
          <label key={k} className={cn('state-layer inline-flex h-11 cursor-pointer items-center gap-2 rounded-bo-pill border px-4 text-bo-nav font-semibold',
            mode === k ? 'border-bo-ink bg-bo-brand-tint text-bo-ink' : 'border-bo-line')}>
            <input type="radio" name="past-mode" checked={mode === k} onChange={() => setMode(k)} className="sr-only" />
            {k === 'session' ? 'By session' : `By ${seatWord(o)}`}
          </label>
        ))}
      </fieldset>

      {mode === 'session' ? (
        !past.length && !noSession.length ? <p className="text-bo-body text-bo-ink-muted">No past sessions yet.</p> : (
          <div className="flex flex-col gap-3">
            {past.map((s, i) => (
              <details key={s.id} open={i === 0} className="group rounded-bo-xl border border-bo-line bg-bo-surface">
                <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center gap-x-3 px-4 text-bo-body">
                  <span className="font-semibold">{s.label}</span>
                  <span className="text-bo-ink-muted">{sessionHeading(s)}</span>
                  <span className="ml-auto flex items-center gap-2 text-bo-body"><SessionSummary s={s} /><Icon name="keyboard_arrow_down" size={20} className="transition-transform group-open:rotate-180" /></span>
                </summary>
                <div className="px-3 pb-3"><Checklist sessionId={s.id} /></div>
              </details>
            ))}
            {noSession.length > 0 && <NoSessionList people={noSession} />}
          </div>
        )
      ) : (
        <div className="flex flex-col gap-4">
          <label className="flex max-w-sm flex-col gap-1 text-bo-nav font-semibold">
            {seatWord(o) === 'fellowship' ? 'Fellowship' : seatWord(o) === 'office' ? 'Office' : 'Unit'}
            <select value={seat} onChange={(e) => setSeat(e.target.value)} className={field}>
              {seats.map((s) => <option key={s.id} value={s.id}>{s.long ? `${s.label} · ${s.long}` : s.label}</option>)}
            </select>
          </label>
          {seat && <Timeline seatId={seat} />}
        </div>
      )}
    </div>
  );
}

function NoSessionList({ people }: { people: Member[] }) {
  return (
    <section className="flex flex-col gap-2 rounded-bo-xl border border-bo-line bg-bo-surface p-4">
      <h3 className="text-bo-body-strong font-semibold">No session yet ({people.length})</h3>
      <p className="text-bo-body text-bo-ink-muted">Their session couldn’t be matched. Use Change to choose it.</p>
      <ul className="flex flex-col divide-y divide-bo-line">
        {people.map((m) => <li key={m.id} className="flex py-2"><Holder m={m} /></li>)}
      </ul>
    </section>
  );
}

/** One seat over the years, newest first: a vertical timeline. */
export function Timeline({ seatId, photos }: { seatId: string; photos?: boolean }) {
  const { o, members } = useUI();
  const holders = (sid: string) => members.filter((m) => m.sessionId === sid && seatIdOf(o, m) === seatId);
  const seat = seatsOf(o).find((s) => s.id === seatId);
  if (!o.sessions.length) return <NoSession />;
  return (
    <ol className="relative flex flex-col gap-1 border-l-2 border-bo-line pl-5" aria-label={`${seat?.label ?? ''} by session, newest first`}>
      {o.sessions.map((s) => {
        const h = holders(s.id);
        return (
          <li key={s.id} className="relative flex flex-col gap-1 py-2">
            <span aria-hidden="true" className={cn('absolute top-4 -left-[27px] size-3 rounded-bo-pill border-2 border-bo-surface', h.length ? 'bg-bo-ink' : 'bg-bo-line')} />
            <span className="flex flex-wrap items-center gap-2 text-bo-body">
              <span className="font-semibold">{s.label}</span>
              <span className="text-bo-ink-muted">{sessionHeading(s)}</span>
              {s.isCurrent && <StatusPill tone="ok">Current</StatusPill>}
            </span>
            {h.length
              ? h.map((m) => <span key={m.id} className="flex"><Holder m={m} photos={photos} clash={h.length > 1} /></span>)
              : <EmptySeat label={`${seat?.label ?? ''}, ${s.label}`} prefill={prefill(o, s.id, seatId)} />}
          </li>
        );
      })}
    </ol>
  );
}

/** Household Executives, “By office”. */
export function OfficeView() {
  const { o } = useUI();
  const [office, setOffice] = useState(o.offices[0]?.id ?? '');
  return (
    <div className="flex flex-col gap-4">
      <label className="flex max-w-sm flex-col gap-1 text-bo-nav font-semibold">
        Office
        <select value={office} onChange={(e) => setOffice(e.target.value)} className={field}>
          {o.offices.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
        </select>
      </label>
      {office && <Timeline seatId={office} photos />}
    </div>
  );
}

/** One Household Executive’s card: photo (or initials), office, name, fellowship, photo controls. */
function OfficerCard({ m, clash }: { m: Member; clash: boolean }) {
  return (
    <li className="flex gap-3 rounded-bo-xl border border-bo-line bg-bo-surface p-3">
      <Avatar m={m} size={72} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-start gap-2">
          <span className="min-w-0 flex-1 text-bo-nav font-semibold text-bo-ink-muted">{m.office ?? m.position}</span>
          <Tick m={m} />
        </span>
        <PersonLink m={m} className="break-words" />
        {m.fellowship && <span className="text-bo-small text-bo-ink-muted">{m.fellowship}</span>}
        {clash && <StatusPill tone="warn">More than one person</StatusPill>}
        <span className="-ml-3 mt-1 flex flex-wrap items-center">
          <PhotoControls m={m} />
          <ChangeButton m={m} />
        </span>
      </div>
    </li>
  );
}

/** Household Executives, “By generation”: newest down to the first, every office as a card. */
export function GenerationsView() {
  const { o, members } = useUI();
  const noSession = members.filter((m) => !m.sessionId);
  if (!o.sessions.length) return <NoSession />;
  return (
    <div className="flex flex-col gap-4">
      {o.photos && (
        <p className="flex gap-2 text-bo-body text-bo-ink-muted">
          <Icon name="public" size={20} className="mt-px shrink-0" />
          Only the current generation’s photos appear on the public Leadership page. Photos: JPEG, PNG or WebP, up to 5 MB.
        </p>
      )}
      {o.sessions.map((s, i) => <Generation key={s.id} s={s} open={i < 2} />)}
      {noSession.length > 0 && <NoSessionList people={noSession} />}
    </div>
  );
}

function Generation({ s, open }: { s: SessionOpt; open: boolean }) {
  const { o } = useUI();
  const by = useBySeat(s.id);
  const unmatched = [...by].filter(([k]) => !o.offices.some((x) => x.id === k)).flatMap(([, v]) => v);
  return (
    <details open={open} className="group rounded-bo-xl border border-bo-line bg-bo-surface-muted">
      <summary className="flex min-h-16 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
        <span className="flex flex-col">
          <span className="text-bo-title font-semibold">{sessionHeading(s)}</span>
          <span className="text-bo-body text-bo-ink-muted">{s.label}{s.theme ? ` · “${s.theme}”` : ''}</span>
        </span>
        {s.isCurrent && <StatusPill tone="ok">Current · on the Leadership page</StatusPill>}
        <span className="ml-auto flex items-center gap-2 text-bo-body text-bo-ink-muted">
          {filledCount(o.offices, by)} of {o.offices.length} filled
          <Icon name="keyboard_arrow_down" size={20} className="transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <ul className="grid gap-3 px-3 pb-3 medium:grid-cols-2 large:grid-cols-3">
        {o.offices.map((office) => {
          const holders = by.get(office.id) ?? [];
          return holders.length
            ? holders.map((m) => <OfficerCard key={m.id} m={m} clash={holders.length > 1} />)
            : (
              <li key={office.id} className="flex flex-col justify-center gap-1 rounded-bo-xl border border-dashed border-bo-line p-3">
                <span className="text-bo-nav font-semibold text-bo-ink-muted">{office.label}</span>
                <EmptySeat label={`${office.label}, ${s.label}`} prefill={prefill(o, s.id, office.id)} />
              </li>
            );
        })}
        {unmatched.map((m) => <OfficerCard key={m.id} m={m} clash={false} />)}
      </ul>
    </details>
  );
}

/** Household Executives, “Grid”: sessions as rows, offices as columns. Wide screens only. */
export function GridView() {
  const { o, members } = useUI();
  const cell = (sid: string, oid: string) => members.filter((m) => m.sessionId === sid && m.officeId === oid);
  return (
    <div className="flex flex-col gap-3">
      <p className="rounded-bo-md border border-dashed border-bo-line bg-bo-surface p-6 text-center text-bo-body text-bo-ink-muted expanded:hidden">
        The grid needs a wider screen. Open this page on a computer, or use “By generation” or “By office”.
      </p>
      <div className="hidden flex-col gap-3 expanded:flex">
        <div className="flex items-center justify-between gap-3">
          <p className="text-bo-body text-bo-ink-muted">Each row is a session, newest first. Scroll sideways for every office.</p>
          <a href="/backoffice/contacts/export/grid" download
            className="state-layer inline-flex h-11 shrink-0 items-center gap-1.5 rounded-bo-pill border border-bo-line bg-bo-surface px-4 text-bo-nav font-semibold">
            <Icon name="download" size={20} /> Export this grid (.xlsx)
          </a>
        </div>
        <div className="max-h-[70vh] overflow-auto rounded-bo-md border border-bo-line bg-bo-surface">
          <table className="text-left text-bo-body">
            <thead className="sticky top-0 z-20 bg-bo-surface-muted">
              <tr>
                <th scope="col" className="sticky left-0 z-30 min-w-40 border-r border-b border-bo-line bg-bo-surface-muted p-3 font-semibold">Session</th>
                {o.offices.map((x) => <th key={x.id} scope="col" className="min-w-44 border-b border-bo-line p-3 font-semibold">{x.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {o.sessions.map((s) => (
                <tr key={s.id} className="border-b border-bo-line align-top last:border-0">
                  <th scope="row" className="sticky left-0 z-10 border-r border-bo-line bg-bo-surface p-3 font-semibold whitespace-nowrap">
                    {s.label}<span className="block text-bo-small font-normal text-bo-ink-muted">{s.generation}{s.isCurrent ? ' · current' : ''}</span>
                  </th>
                  {o.offices.map((x) => {
                    const h = cell(s.id, x.id);
                    return (
                      <td key={x.id} className={cn('p-3', h.length > 1 && 'bg-bo-warning-tint')}>
                        {h.length ? h.map((m) => <span key={m.id} className="block"><PersonLink m={m} /></span>) : <span className="text-bo-ink-muted">–</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
