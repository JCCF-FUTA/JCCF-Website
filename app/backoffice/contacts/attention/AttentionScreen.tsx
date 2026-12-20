'use client';

import Link from 'next/link';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import type { Attention } from '@/lib/lists/attention';
import type { Member } from '@/lib/lists/data';
import { RemoveDialog } from '../Danger';
import { matchTypedAgain, settleSeat } from '../list-actions';
import { useSnack } from '../Snackbar';
import { EntryDialog } from '../[slug]/EntryDialog';
import { Avatar, displayName, entryLabel, type ScreenOptions } from '../[slug]/shared';

const button = 'state-layer inline-flex min-h-11 items-center gap-1.5 rounded-bo-pill px-4 text-bo-nav font-semibold disabled:opacity-50';
const WORD = { session: 'session', fellowship: 'fellowship', office: 'office', unit: 'unit' } as const;

/** Settle each case: keep one person in a seat (or move someone with Change), or link what couldn't be matched. */
export function AttentionScreen({ a, options }: { a: Attention; options: Record<string, ScreenOptions> }) {
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ slug: string; m: Member } | null>(null);
  const [removing, setRemoving] = useState<{ slug: string; list: string; m: Member } | null>(null);
  const { say, snackbar } = useSnack();

  async function keep(seat: string) {
    setBusy(true);
    say(await settleSeat(chosen[seat]).catch(() => ({ ok: false as const, error: 'That didn’t reach the server. Try again.' })));
    setBusy(false);
  }
  async function again() {
    setBusy(true);
    say(await matchTypedAgain().catch(() => ({ ok: false as const, error: 'That didn’t reach the server. Try again.' })));
    setBusy(false);
  }

  if (!a.total) {
    return (
      <div className="flex flex-col gap-3 rounded-bo-xl border border-bo-line bg-bo-surface p-5">
        <p className="flex items-center gap-2 text-bo-title font-semibold"><Icon name="check_circle" size={24} className="text-bo-success" /> Everything is settled.</p>
        {a.rulesOff.length ? (
          <p className="text-bo-body">
            One last step, for whoever looks after the database: in Supabase → SQL Editor, run <code className="rounded-bo-sm bg-bo-surface-muted px-1.5 py-0.5">supabase/migrations/0010_seat_rules.sql</code> (SETUP.md §4).
            It switches on the seat rule for: {a.rulesOff.join(', ')}. After that the database itself refuses a second person in any seat.
          </p>
        ) : <p className="text-bo-body">Every seat rule is switched on.</p>}
        <Link href="/backoffice/contacts" className="self-start font-semibold text-bo-brand-strong">Back to the lists</Link>
        {snackbar}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {a.seats.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-bo-title-lg font-semibold">More than one person in a seat ({a.seats.length})</h2>
          <p className="text-bo-body text-bo-ink-muted">Choose who keeps each seat. The others come off that seat only: they stay in your contacts and on any other lists. If someone belongs in another seat, use Change instead.</p>
          <ul className="flex flex-col gap-3">
            {a.seats.map((s) => (
              <li key={s.seat} className="flex flex-col gap-3 rounded-bo-xl border border-bo-warning bg-bo-surface p-4">
                <p className="text-bo-body"><strong>{s.list}: {s.label}</strong> has {s.members.length} people.</p>
                <fieldset className="flex flex-col gap-2">
                  <legend className="sr-only">Who keeps {s.label}</legend>
                  {s.members.map((m) => (
                    <div key={m.id} className={cn('flex flex-wrap items-center gap-3 rounded-bo-md border p-2', chosen[s.seat] === m.id ? 'border-bo-ink bg-bo-brand-tint/40' : 'border-bo-line')}>
                      <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3">
                        <input type="radio" name={s.seat} checked={chosen[s.seat] === m.id} onChange={() => setChosen((x) => ({ ...x, [s.seat]: m.id }))} className="size-5 accent-bo-brand" />
                        <Avatar m={m} size={36} />
                        <span className="flex flex-col">
                          <span className="font-semibold">Keep {displayName(m)}</span>
                          <span className="text-bo-small text-bo-ink-muted">{[m.fellowship, m.email ? 'has an email' : 'no email', `on ${m.listCount} ${m.listCount === 1 ? 'list' : 'lists'}`].filter(Boolean).join(' · ')}</span>
                        </span>
                      </label>
                      {options[s.slug] && <button type="button" className={cn(button, 'text-bo-brand-strong')} onClick={() => setEditing({ slug: s.slug, m })}>Change<span className="sr-only"> {m.name}</span></button>}
                    </div>
                  ))}
                </fieldset>
                <button type="button" disabled={busy || !chosen[s.seat]} onClick={() => void keep(s.seat)} className={cn(button, 'self-start bg-bo-ink text-bo-on-ink')}>
                  {chosen[s.seat] ? `Keep ${s.members.find((m) => m.id === chosen[s.seat])?.name.split(' ')[0]}` : 'Choose who keeps it'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {a.unlinked.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 className="text-bo-title-lg font-semibold">Couldn’t be matched ({a.unlinked.length})</h2>
            <button type="button" disabled={busy} onClick={() => void again()} className={cn(button, 'border border-bo-line')}>
              <Icon name="sync" size={20} /> Match again
            </button>
          </div>
          <p className="text-bo-body text-bo-ink-muted">
            What was typed for these didn’t match a session, fellowship, office or unit. Use Change to choose it. “Match again” helps after you add a session or a fellowship’s other name.
          </p>
          <ul className="flex flex-col divide-y divide-bo-line rounded-bo-xl border border-bo-line bg-bo-surface">
            {a.unlinked.map((u) => (
              <li key={u.member.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
                <span className="flex min-w-0 flex-1 flex-col">
                  <Link href={`/backoffice/contacts/person/${u.member.contactId}`} className="font-semibold text-bo-brand-strong">{displayName(u.member)}</Link>
                  <span className="text-bo-body">{u.list}</span>
                  <span className="text-bo-small text-bo-ink-muted">
                    {u.missing.map((k) => {
                      const typed = k === 'session' ? u.typed.session : k === 'fellowship' ? u.typed.fellowship : u.typed.position;
                      return typed ? `${WORD[k]}: “${typed}” not matched` : `no ${WORD[k]}`;
                    }).join(' · ')}
                  </span>
                </span>
                {options[u.slug] && <button type="button" className={cn(button, 'text-bo-brand-strong')} onClick={() => setEditing({ slug: u.slug, m: u.member })}>Change</button>}
                <button type="button" className={cn(button, 'text-bo-brand-strong')} onClick={() => setRemoving({ slug: u.slug, list: u.list, m: u.member })}>Remove from this list</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {editing && options[editing.slug] && (
        <EntryDialog o={options[editing.slug]} mode={{ kind: 'edit', member: editing.m }} onClose={() => setEditing(null)} onSaved={(t) => say({ tone: 'ok', text: t })} />
      )}
      {removing && (
        <RemoveDialog entries={[{ id: removing.m.id, label: entryLabel(removing.m, removing.slug) }]} listName={removing.list} onPublic={0} onClose={() => setRemoving(null)} say={say} />
      )}
      {snackbar}
    </div>
  );
}
