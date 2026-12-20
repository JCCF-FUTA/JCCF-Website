'use client';

import { useActionState, useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import type { Rejected } from '@/lib/newsletter/contacts';
import { addToList, combineLists, createList, type AddState, type ListFormState } from './actions';

const field = 'w-full min-h-11 rounded-bo-md border border-bo-line-strong bg-bo-surface-muted focus:bg-bo-surface px-4 py-3 text-bo-body text-bo-ink aria-invalid:border-bo-danger disabled:opacity-60';
const PASTE_HINT = 'One per line: an email, “email, name” or “Name <email>”. Several addresses on one line work too.';

function Err({ msg }: { msg?: string }) {
  return msg ? <span role="alert" className="text-bo-small text-bo-danger">{msg}</span> : null;
}

function Submit({ pending, icon, children, disabled }: { pending: boolean; icon: string; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button disabled={pending || disabled} className="state-layer inline-flex h-11 items-center gap-1.5 self-start rounded-bo-pill bg-bo-ink px-5 text-bo-nav font-semibold text-bo-on-ink disabled:opacity-50">
      <Icon name={pending ? 'progress_activity' : icon} size={20} className={pending ? 'animate-spin' : undefined} />
      {children}
    </button>
  );
}

function Consent({ error, children = 'These people agreed to receive emails from JCCF.' }: { error?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="flex min-h-12 items-start gap-3 py-1 text-bo-body">
        <input type="checkbox" name="consent" aria-invalid={!!error || undefined} className="mt-0.5 size-5 shrink-0 accent-bo-brand" />
        <span>{children}</span>
      </label>
      <Err msg={error} />
    </div>
  );
}

function RejectedRows({ rows }: { rows?: Rejected[] }) {
  if (!rows?.length) return null;
  return (
    <details className="rounded-bo-md border border-bo-line">
      <summary className="flex min-h-12 cursor-pointer items-center px-4 text-bo-nav font-semibold">{rows.length} line{rows.length === 1 ? '' : 's'} not added</summary>
      <ul className="max-h-64 overflow-y-auto px-4 pb-3 text-bo-small">
        {rows.slice(0, 500).map((x, i) => (
          <li key={i} className="flex gap-3 border-t border-bo-line py-1.5">
            {x.row > 0 && <span className="w-14 shrink-0 text-bo-ink-muted">Line {x.row}</span>}
            <span className="min-w-0 flex-1 break-all">{x.value}</span>
            <span className="shrink-0 text-bo-ink-muted">{x.reason}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Disclosure({ icon, title, open, children }: { icon: string; title: string; open?: boolean; children: React.ReactNode }) {
  return (
    <details className="group rounded-bo-xl border border-bo-line bg-bo-surface" open={open}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 px-5 text-bo-body-strong font-semibold">
        <Icon name={icon} size={20} /> {title}
        <Icon name="keyboard_arrow_down" size={20} className="ml-auto transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-5 pb-5">{children}</div>
    </details>
  );
}

/** "New list": name it, optionally paste the first people. */
export function NewList({ disabled }: { disabled?: boolean }) {
  const [state, action, pending] = useActionState<ListFormState, FormData>(createList, undefined);
  const f = state?.fields ?? {};
  return (
    <Disclosure icon="add" title="New list" open={!!state}>
      <form action={action} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-bo-nav font-semibold">List name</span>
          <input name="name" maxLength={80} placeholder="e.g. Unit coordinators 2026/27" className={field} aria-invalid={!!f.name || undefined} disabled={disabled} />
          <Err msg={f.name} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-bo-nav font-semibold">People <span className="font-normal text-bo-ink-muted">(optional, you can add them later)</span></span>
          <textarea name="emails" rows={4} className={field} aria-invalid={!!f.emails || undefined} disabled={disabled} />
          {f.emails ? <Err msg={f.emails} /> : <span className="text-bo-small text-bo-ink-muted">{PASTE_HINT}</span>}
        </label>
        <Consent error={f.consent}>If you added people: they agreed to receive emails from JCCF.</Consent>
        <Submit pending={pending} icon="add" disabled={disabled}>Create list</Submit>
        {state?.error && <p role="alert" className="text-bo-body text-bo-danger">{state.error}</p>}
        <RejectedRows rows={state?.rejected} />
      </form>
    </Disclosure>
  );
}

/** "Combine lists": everyone on two or more lists, in a new list. */
export function CombineLists({ lists, disabled }: { lists: { id: string; name: string; count: number }[]; disabled?: boolean }) {
  const [state, action, pending] = useActionState<ListFormState, FormData>(combineLists, undefined);
  const f = state?.fields ?? {};
  return (
    <Disclosure icon="merge" title="Combine lists" open={!!state}>
      <form action={action} className="flex flex-col gap-4">
        <fieldset className="flex flex-col" aria-describedby={f.lists ? 'combine-err' : undefined}>
          <legend className="mb-1 text-bo-nav font-semibold">Lists to combine</legend>
          {lists.map((l) => (
            <label key={l.id} className="flex min-h-12 items-center gap-3 text-bo-body">
              <input type="checkbox" name="lists" value={l.id} className="size-5 shrink-0 accent-bo-brand" disabled={disabled} />
              <span>{l.name} <span className="text-bo-ink-muted">({l.count})</span></span>
            </label>
          ))}
          <span id="combine-err"><Err msg={f.lists} /></span>
        </fieldset>
        <label className="flex flex-col gap-1.5">
          <span className="text-bo-nav font-semibold">Name of the new list</span>
          <input name="name" maxLength={80} placeholder="e.g. All coordinators and presidents" className={field} aria-invalid={!!f.name || undefined} disabled={disabled} />
          <Err msg={f.name} />
        </label>
        <p className="text-bo-small text-bo-ink-muted">Everyone appears once, even if they’re on several lists. The original lists stay as they are.</p>
        <Submit pending={pending} icon="merge" disabled={disabled}>Combine into a new list</Submit>
        {state?.error && <p role="alert" className="text-bo-body text-bo-danger">{state.error}</p>}
      </form>
    </Disclosure>
  );
}

type How = 'paste' | 'csv' | 'list' | 'subscribers';
const HOW: { id: How; label: string; icon: string }[] = [
  { id: 'paste', label: 'Type or paste', icon: 'edit' },
  { id: 'csv', label: 'CSV file', icon: 'upload' },
  { id: 'list', label: 'From another list', icon: 'list_alt' },
  { id: 'subscribers', label: 'All subscribers', icon: 'groups' },
];

/** Add people to one list, four ways. */
export function AddPeople({ listId, otherLists, subscribers }: { listId: string; otherLists: { id: string; name: string; count: number }[]; subscribers: number }) {
  const [state, action, pending] = useActionState<AddState, FormData>(addToList.bind(null, listId), undefined);
  const [how, setHow] = useState<How>('paste');
  const f = state?.fields ?? {};
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="how" value={how} />
      <div role="radiogroup" aria-label="How to add people" className="flex flex-wrap gap-2">
        {HOW.map((h) => (
          <button key={h.id} type="button" role="radio" aria-checked={how === h.id} onClick={() => setHow(h.id)}
            className={cn('state-layer inline-flex h-11 items-center gap-1.5 rounded-bo-pill border px-4 text-bo-nav font-semibold',
              how === h.id ? 'border-bo-ink bg-bo-brand-tint text-bo-ink' : 'border-bo-line bg-bo-surface')}>
            <Icon name={h.icon} size={20} /> {h.label}
          </button>
        ))}
      </div>

      {how === 'paste' && (<>
        <label className="flex flex-col gap-1.5">
          <span className="text-bo-nav font-semibold">Addresses</span>
          <textarea name="emails" rows={5} className={field} aria-invalid={!!f.emails || undefined} />
          {f.emails ? <Err msg={f.emails} /> : <span className="text-bo-small text-bo-ink-muted">{PASTE_HINT}</span>}
        </label>
        <Origin />
        <Consent error={f.consent} />
      </>)}

      {how === 'csv' && (<>
        <label className="flex flex-col gap-1.5">
          <span className="text-bo-nav font-semibold">CSV file</span>
          <input name="file" type="file" accept=".csv,text/csv" aria-invalid={!!f.file || undefined}
            className="text-bo-body file:mr-3 file:h-11 file:rounded-bo-pill file:border file:border-bo-line file:bg-bo-surface file:px-4 file:font-semibold" />
          {f.file ? <Err msg={f.file} /> : <span className="text-bo-small text-bo-ink-muted">Columns <code>email,name</code>, one person per row. From Google Sheets or Excel: File → Download → CSV.</span>}
        </label>
        <Origin />
        <Consent error={f.consent} />
      </>)}

      {how === 'list' && (
        otherLists.length ? (
          <label className="flex flex-col gap-1.5">
            <span className="text-bo-nav font-semibold">Copy everyone from</span>
            <select name="from" className={field} aria-invalid={!!f.from || undefined} defaultValue="">
              <option value="" disabled>Choose a list</option>
              {otherLists.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.count})</option>)}
            </select>
            <Err msg={f.from} />
          </label>
        ) : <p className="text-bo-body text-bo-ink-muted">There are no other lists yet.</p>
      )}

      {how === 'subscribers' && (
        <p className="text-bo-body">Adds all <strong>{subscribers}</strong> active newsletter subscribers to this list. People who join the newsletter later aren’t added automatically.</p>
      )}

      <Submit pending={pending} icon="group_add" disabled={how === 'list' && !otherLists.length}>Add to the list</Submit>
      {state?.ok && <p role="status" className="text-bo-body text-bo-success">{state.ok}</p>}
      {state?.error && <p role="alert" className="text-bo-body text-bo-danger">{state.error}</p>}
      <RejectedRows rows={state?.rejected} />
    </form>
  );
}

function Origin() {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-bo-nav font-semibold">Where did these addresses come from? <span className="font-normal text-bo-ink-muted">(optional)</span></span>
      <input name="origin" maxLength={200} placeholder="e.g. Coordinators’ meeting sign-up sheet" className={field} />
    </label>
  );
}
