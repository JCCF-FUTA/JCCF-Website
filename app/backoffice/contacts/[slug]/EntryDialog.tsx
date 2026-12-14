'use client';

import { useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { GREETING_HINT, GREETING_LABEL, LIMITS } from '@/lib/contacts/fields';
import { nameKey, nameWords } from '@/lib/contacts/import';
import { HOUSEHOLD } from '@/lib/lists/catalog';
import type { Member } from '@/lib/lists/data';
import type { EntryInput, Holder } from '@/lib/lists/members';
import { updateContactDetails } from '../actions';
import { saveEntry } from '../list-actions';
import { BirthdayFields, Err, field } from '../Fields';
import { closeModal, Modal } from '../Modal';
import { displayName, type ScreenOptions } from './shared';

/** `person`: add this person (someone already in contacts) without asking who. */
export type EntryMode = { kind: 'add'; prefill?: EntryInput; person?: { id: string; name: string } } | { kind: 'edit'; member: Member };

function Labelled({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-label-lg font-semibold">{label}{hint && <span className="font-normal text-on-surface-variant"> {hint}</span>}</span>
      {children}
      <Err msg={error} />
    </label>
  );
}

/** The sentence for a filled seat: “RCF already has a President for 2026/2027: Tolu Ade.” */
function seatTaken(o: ScreenOptions, input: EntryInput, holder: string) {
  const session = o.sessions.find((s) => s.id === input.sessionId)?.label ?? 'that session';
  switch (o.rule.seatBy) {
    case 'fellowship': {
      const f = o.fellowships.find((x) => x.id === input.fellowshipId);
      return `${f?.short ?? 'That fellowship'} already has a ${o.rule.holder} for ${session}: ${holder}.`;
    }
    case 'office': return `${session} already has a ${o.offices.find((x) => x.id === input.officeId)?.label ?? 'holder for that office'}: ${holder}.`;
    case 'unit': return `The ${o.units.find((x) => x.id === input.unitId)?.label ?? ''} unit already has an assistant for ${session}: ${holder}.`;
    case 'position': return `${input.position} is already held by ${holder}.`;
    default: return `That place is already taken by ${holder}.`;
  }
}

const first = (name: string) => name.split(/\s+/)[0] || name;

/**
 * “Add person” and “Change”. The fields follow the list: session, fellowship, office, unit, position, title,
 * current. When the seat is taken, nothing is saved: the executive sees who holds it and chooses
 * “Keep …” or “Replace with …” (neither is chosen for them).
 * “Change” also edits the person's own details (name, email, phone, birthday, notes). Those belong to the
 * person, so they change on every list they're on.
 */
export function EntryDialog({ o, mode, onClose, onSaved }: { o: ScreenOptions; mode: EntryMode; onClose: () => void; onSaved: (message: string) => void }) {
  const r = o.rule;
  const editing = mode.kind === 'edit' ? mode.member : null;
  const fixed = mode.kind === 'add' ? mode.person ?? null : null;
  const start: EntryInput = editing
    ? { sessionId: editing.sessionId, fellowshipId: editing.fellowshipId, officeId: editing.officeId, unitId: editing.unitId, position: editing.position, isCurrent: editing.isCurrent }
    : { sessionId: r.usesSession && r.seatBy ? o.currentSessionId : null, isCurrent: true, ...(mode.kind === 'add' ? mode.prefill : {}) };
  const [input, setInput] = useState<EntryInput>(start);
  const [who, setWho] = useState<'new' | 'existing'>('new');
  const [find, setFind] = useState('');
  const [contactId, setContactId] = useState('');
  const detailsOf = (m: Member) => ({ title: m.title ?? '', greeting_name: m.greetingName ?? '', full_name: m.name, email: m.email ?? '', phone: m.phone ?? '', notes: m.notes ?? '' });
  const [person, setPerson] = useState<Record<string, string>>(editing ? detailsOf(editing) : {});
  const [birthday, setBirthday] = useState<{ day: number | null; month: number | null }>(
    editing ? { day: editing.birthdayDay, month: editing.birthdayMonth } : { day: null, month: null });
  // The details as last saved, so a second press (e.g. "Replace" after a seat question) doesn't save them twice.
  const savedDetails = useRef(JSON.stringify({ person, birthday }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [clash, setClash] = useState<{ holder: Holder; sentence: string } | null>(null);
  const [kept, setKept] = useState(false);
  const [pending, setPending] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const set = (k: keyof EntryInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setInput((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value || null }));
    setClash(null); setKept(false);
  };
  const setP = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setPerson((x) => ({ ...x, [k]: e.target.value }));

  const matches = useMemo(() => {
    const needle = find.trim().toLowerCase();
    if (!needle) return [];
    return o.contacts.filter((c) => c.full_name.toLowerCase().includes(needle) || c.fellowship?.toLowerCase().includes(needle)).slice(0, 8);
  }, [find, o.contacts]);

  // Someone new whose name is already in contacts (the same name, or two name words in common): ask first.
  const typed = who === 'new' && !editing && !fixed ? person.full_name ?? '' : '';
  const alike = useMemo(() => {
    const words = nameWords(typed);
    if (!nameKey(typed)) return [];
    return o.contacts.filter((c) => {
      if (nameKey(c.full_name) === nameKey(typed)) return true;
      const theirs = new Set(nameWords(c.full_name));
      return words.filter((w) => theirs.has(w)).length >= 2;
    }).slice(0, 3);
  }, [typed, o.contacts]);

  const name = editing ? (person.full_name?.trim() ? `${person.title?.trim() ? `${person.title.trim()} ` : ''}${person.full_name.trim()}` : displayName(editing))
    : fixed ? fixed.name
    : who === 'existing' ? o.contacts.find((c) => c.id === contactId)?.full_name ?? 'this person'
    : person.full_name?.trim() || 'this person';

  async function submit(replace: boolean) {
    setError(''); setErrors({});
    if (!editing && !fixed && who === 'existing' && !contactId) { setErrors({ contact_id: 'Choose who to add.' }); return; }
    setPending(true);
    try {
      if (editing) {
        // 1. The person's details, when they changed. A problem there stops before the entry is touched.
        const now = JSON.stringify({ person, birthday });
        let detailsSaved = false;
        if (now !== savedDetails.current) {
          const d = await updateContactDetails(editing.contactId, {
            ...person, full_name: person.full_name ?? '',
            birthday_day: birthday.day ? String(birthday.day) : '', birthday_month: birthday.month ? String(birthday.month) : '',
          });
          if (!d.ok) { setError(d.error ?? 'Please fix the highlighted fields.'); setErrors(d.fields ?? {}); return; }
          savedDetails.current = now;
          detailsSaved = d.changed;
        }
        // 2. The entry, when it changed (or the executive chose to replace whoever holds the seat).
        if (!replace && JSON.stringify(input) === JSON.stringify(start)) {
          onSaved(detailsSaved ? `Saved ${name}’s details.` : 'Nothing changed.');
          closeModal(formRef.current);
          return;
        }
      }
      const res = await saveEntry({
        slug: o.slug, input, replace,
        ...(editing ? { memberId: editing.id }
          : fixed ? { contactId: fixed.id }
          : who === 'existing' ? { contactId }
          : { person: { ...person, birthday_day: birthday.day ? String(birthday.day) : '', birthday_month: birthday.month ? String(birthday.month) : '' } }),
      });
      if (res.ok) { onSaved(res.message); closeModal(formRef.current); return; }
      if ('clash' in res) { setClash({ holder: res.clash, sentence: seatTaken(o, input, res.clash.name) }); return; }
      setError(res.error);
      setErrors(res.fields ?? {});
    } catch {
      setError('That didn’t reach the server. Check your connection and try again.');
    } finally {
      setPending(false);
    }
  }

  // The person's own details: typed for someone new, prefilled (and editable) when changing an entry.
  const details = (
    <div className="grid gap-4 medium:grid-cols-2">
      <div className={r.usesTitle ? 'grid grid-cols-[7rem_1fr] gap-3 medium:col-span-2' : 'medium:col-span-2'}>
        {r.usesTitle && (
          <Labelled label="Title" hint="(optional)">
            <input value={person.title ?? ''} onChange={setP('title')} maxLength={40} placeholder="Prof." autoComplete="off" className={field} />
          </Labelled>
        )}
        <Labelled label="Full name" error={errors.full_name}>
          <input value={person.full_name ?? ''} onChange={setP('full_name')} required maxLength={LIMITS.name} autoComplete="off" aria-invalid={!!errors.full_name || undefined} className={field} />
        </Labelled>
      </div>
      <div className="flex flex-col gap-1.5 medium:col-span-2">
        <Labelled label={GREETING_LABEL} hint="(optional)">
          <input value={person.greeting_name ?? ''} onChange={setP('greeting_name')} maxLength={40} placeholder="e.g. Tolu" autoComplete="off" aria-describedby="entry-greeting-hint" className={`${field} medium:max-w-80`} />
        </Labelled>
        <span id="entry-greeting-hint" className="text-body-sm text-on-surface-variant">{GREETING_HINT}</span>
      </div>
      <Labelled label="Email" hint="(optional)" error={errors.email}>
        <input type="email" value={person.email ?? ''} onChange={setP('email')} maxLength={LIMITS.email} autoComplete="off" aria-invalid={!!errors.email || undefined} className={field} />
      </Labelled>
      <Labelled label="Phone" hint="(optional)">
        <input type="tel" value={person.phone ?? ''} onChange={setP('phone')} maxLength={LIMITS.phone} autoComplete="off" className={field} />
      </Labelled>
      <BirthdayFields day={birthday.day} month={birthday.month} error={errors.birthday} onChange={(day, month) => setBirthday({ day, month })} />
      <Labelled label={o.slug === 'fathers-of-the-land' ? 'Note' : 'Notes'} hint="(optional, only executives see it)">
        <textarea value={person.notes ?? ''} onChange={setP('notes')} rows={2} maxLength={LIMITS.notes} className={field} />
      </Labelled>
    </div>
  );

  const fellowshipOptions = [...o.fellowships, ...(r.seatBy === 'fellowship' ? [{ id: HOUSEHOLD.id, short: 'JCCF', name: `${HOUSEHOLD.name} (not a fellowship seat)` }] : [])];
  const verb = editing ? 'Save' : `Add to ${o.listName}`;

  return (
    <Modal title={editing ? `Change ${name}` : fixed ? `Add ${name} to ${o.listName}` : `Add a person to ${o.listName}`} onClose={onClose} wide>
      <form ref={formRef} onSubmit={(e) => { e.preventDefault(); void submit(false); }} className="flex flex-col gap-5" noValidate>
        {!editing && !fixed && (
          <>
            <fieldset className="flex flex-wrap gap-x-6">
              <legend className="sr-only">Who</legend>
              <label className="flex min-h-12 items-center gap-3 text-body-md">
                <input type="radio" checked={who === 'new'} onChange={() => setWho('new')} className="size-5 accent-primary" /> Someone new
              </label>
              <label className="flex min-h-12 items-center gap-3 text-body-md">
                <input type="radio" checked={who === 'existing'} onChange={() => setWho('existing')} disabled={!o.contacts.length} className="size-5 accent-primary" /> Someone already in contacts
              </label>
            </fieldset>

            {who === 'new' ? (
              <>
                {details}
                {alike.length > 0 && (
                  <div role="status" className="flex flex-col gap-2 rounded-xl border border-outline-variant bg-surface-container-low p-3 text-body-md">
                    <p>Already in contacts. If it’s one of them, add them instead of making a copy:</p>
                    <ul className="flex flex-col gap-1">
                      {alike.map((c) => (
                        <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span><strong>{c.full_name}</strong>{c.fellowship && <span className="text-on-surface-variant"> · {c.fellowship}</span>}</span>
                          <button type="button" onClick={() => { setWho('existing'); setContactId(c.id); setFind(c.full_name); setClash(null); }} className="min-h-12 font-semibold text-primary underline">It’s them</button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-col gap-2">
                <Labelled label="Find them" error={errors.contact_id}>
                  <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Name or fellowship" autoComplete="off" className={field} />
                </Labelled>
                {find.trim() && !matches.length && <p className="text-body-md text-on-surface-variant">Nobody in contacts matches. Choose “Someone new”.</p>}
                {matches.length > 0 && (
                  <fieldset className="flex flex-col">
                    <legend className="sr-only">Choose a person</legend>
                    {matches.map((c) => (
                      <label key={c.id} className="flex min-h-12 items-center gap-3 text-body-md">
                        <input type="radio" checked={contactId === c.id} onChange={() => { setContactId(c.id); setClash(null); }} className="size-5 shrink-0 accent-primary" />
                        <span>{c.full_name}{c.fellowship && <span className="text-on-surface-variant"> · {c.fellowship}</span>}</span>
                      </label>
                    ))}
                  </fieldset>
                )}
              </div>
            )}
          </>
        )}

        {editing && (
          <section className="flex flex-col gap-3" aria-labelledby="entry-details">
            <h3 id="entry-details" className="text-title-sm font-semibold">Details</h3>
            {details}
            {editing.listCount > 1 && (
              <p className="text-body-sm text-on-surface-variant">These details are the same on all {editing.listCount} lists {first(editing.name)} is on.</p>
            )}
            <h3 className="mt-2 text-title-sm font-semibold">On {o.listName}</h3>
          </section>
        )}

        <div className="grid gap-4 medium:grid-cols-2">
          {r.seatBy === 'office' && (
            <Labelled label="Office" error={errors.office}>
              <select value={input.officeId ?? ''} onChange={set('officeId')} aria-invalid={!!errors.office || undefined} className={field}>
                <option value="">Choose the office</option>
                {o.offices.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select>
            </Labelled>
          )}
          {r.seatBy === 'unit' && (
            <Labelled label="Unit" error={errors.unit}>
              <select value={input.unitId ?? ''} onChange={set('unitId')} aria-invalid={!!errors.unit || undefined} className={field}>
                <option value="">Choose the unit</option>
                {o.units.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select>
            </Labelled>
          )}
          {r.usesPosition && (
            <Labelled label={o.slug === 'alumni' ? 'Position held' : 'Position'} hint={r.seatBy ? undefined : '(optional)'} error={errors.position}>
              <input value={input.position ?? ''} onChange={set('position')} list={`${o.slug}-positions`} maxLength={LIMITS.position} autoComplete="off"
                placeholder={o.slug === 'school-officials' ? 'Vice-Chancellor' : 'President, RCF'} aria-invalid={!!errors.position || undefined} className={field} />
              <datalist id={`${o.slug}-positions`}>{o.positions.map((p) => <option key={p} value={p} />)}</datalist>
            </Labelled>
          )}
          {r.usesSession && (
            <Labelled label="Session" hint={r.seatBy ? undefined : '(optional)'} error={errors.session}>
              <select value={input.sessionId ?? ''} onChange={set('sessionId')} aria-invalid={!!errors.session || undefined} className={field}>
                <option value="">{r.seatBy ? 'Choose the session' : 'No session'}</option>
                {o.sessions.map((s) => <option key={s.id} value={s.id}>{s.label} · {s.generation}{s.isCurrent ? ' (current)' : ''}</option>)}
              </select>
            </Labelled>
          )}
          {r.usesFellowship && (
            <Labelled label="Fellowship" hint={r.seatBy === 'fellowship' ? undefined : '(optional)'} error={errors.fellowship}>
              <select value={input.fellowshipId ?? ''} onChange={set('fellowshipId')} aria-invalid={!!errors.fellowship || undefined} className={field}>
                <option value="">{r.seatBy === 'fellowship' ? 'Choose the fellowship' : 'No fellowship'}</option>
                {fellowshipOptions.map((f) => <option key={f.id} value={f.id}>{f.short === f.name ? f.name : `${f.short} · ${f.name}`}</option>)}
              </select>
            </Labelled>
          )}
          {r.ownCurrentFlag && (
            <label className="flex min-h-12 items-center gap-3 self-end text-body-md">
              <input type="checkbox" checked={input.isCurrent !== false} onChange={set('isCurrent')} className="size-5 shrink-0 accent-primary" />
              {o.slug === 'school-officials' ? 'Holds this position now' : 'Current'}
            </label>
          )}
        </div>
        {r.usesSession && r.seatBy && !o.sessions.length && (
          <p className="text-body-md text-error">There are no sessions yet. Start one from the lists home first.</p>
        )}

        {clash && !kept && (
          <div role="alert" className="flex flex-col gap-3 rounded-xl bg-tertiary-container p-4 text-on-tertiary-container">
            <p className="flex gap-2 text-body-lg font-semibold"><Icon name="warning" size={20} className="mt-0.5 shrink-0" /> {clash.sentence}</p>
            <p className="text-body-md">You chose: {name}. If you replace, {clash.holder.name} comes off this seat only. They stay in your contacts and on any other lists.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setKept(true)}
                className="state-layer inline-flex h-11 items-center rounded-full border border-outline bg-surface px-5 text-label-lg font-semibold text-on-surface">
                Keep {first(clash.holder.name)}
              </button>
              <button type="button" disabled={pending} onClick={() => void submit(true)}
                className="state-layer inline-flex h-11 items-center gap-1.5 rounded-full bg-primary px-5 text-label-lg font-semibold text-on-primary disabled:opacity-50">
                {pending && <Icon name="progress_activity" size={20} className="animate-spin" />}
                Replace with {first(name)}
              </button>
            </div>
          </div>
        )}
        {kept && clash && <p role="status" className="text-body-md">Nothing changed. {clash.holder.name} keeps the seat. Choose another seat, or close.</p>}
        {error && <p role="alert" className="text-body-md text-error">{error}</p>}

        <div className="flex flex-wrap gap-2">
          <button disabled={pending || (!!clash && !kept)}
            className="state-layer inline-flex h-11 items-center gap-1.5 rounded-full bg-primary px-5 text-label-lg font-semibold text-on-primary disabled:opacity-50">
            <Icon name={pending && !clash ? 'progress_activity' : editing ? 'check' : 'person_add'} size={20} className={pending && !clash ? 'animate-spin' : undefined} />
            {verb}
          </button>
          <button type="button" onClick={(e) => closeModal(e.currentTarget)}
            className="state-layer inline-flex h-11 items-center rounded-full px-5 text-label-lg font-semibold text-primary">Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
