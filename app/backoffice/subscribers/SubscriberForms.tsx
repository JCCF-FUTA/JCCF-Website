'use client';

import { useActionState, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { addSubscriber, importContacts, type AddState, type ImportState } from './actions';

const field = 'w-full rounded-lg border border-outline bg-surface px-4 py-3 text-body-lg text-on-surface outline-none focus:border-2 focus:border-primary focus:px-[15px] aria-invalid:border-error disabled:opacity-60';

function Err({ id, msg }: { id: string; msg?: string }) {
  return msg ? <span id={id} className="text-body-sm text-error">{msg}</span> : null;
}

function Submit({ pending, icon, children, disabled }: { pending: boolean; icon: string; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button disabled={pending || disabled} className="state-layer inline-flex h-11 items-center gap-1.5 self-start rounded-full bg-primary px-5 text-label-lg font-semibold text-on-primary disabled:opacity-50">
      <Icon name={pending ? 'progress_activity' : icon} size={20} className={pending ? 'animate-spin' : undefined} />
      {children}
    </button>
  );
}

function Consent({ name, error, children }: { name: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="flex min-h-12 items-start gap-3 py-1 text-body-md">
        <input type="checkbox" name={name} required aria-invalid={!!error || undefined} aria-describedby={error ? `${name}-err` : undefined} className="mt-0.5 size-5 shrink-0 accent-primary" />
        <span>{children}</span>
      </label>
      <Err id={`${name}-err`} msg={error} />
    </div>
  );
}

/** One person, typed in. They must have agreed to receive emails. */
export function AddSubscriber({ disabled }: { disabled?: boolean }) {
  const [state, action, pending] = useActionState<AddState, FormData>(addSubscriber, undefined);
  const f = state?.fields ?? {};
  return (
    <details className="group rounded-2xl border border-outline-variant bg-surface" open={!!state}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 px-5 text-title-sm font-semibold">
        <Icon name="add" size={20} /> Add someone
        <Icon name="keyboard_arrow_down" size={20} className="ml-auto transition-transform group-open:rotate-180" />
      </summary>
      <form action={action} className="flex flex-col gap-4 px-5 pb-5">
        <div className="grid gap-4 medium:grid-cols-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-label-lg font-semibold">First name <span className="font-normal text-on-surface-variant">(optional)</span></span>
            <input name="first_name" maxLength={40} placeholder="e.g. Tolu" autoComplete="off" className={field} disabled={disabled} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-label-lg font-semibold">Email</span>
            <input name="email" type="email" required autoComplete="off" className={field} aria-invalid={!!f.email || undefined} aria-describedby={f.email ? 'add-email-err' : undefined} disabled={disabled} />
            <Err id="add-email-err" msg={f.email} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-label-lg font-semibold">Full name <span className="font-normal text-on-surface-variant">(optional)</span></span>
            <input name="name" autoComplete="off" className={field} disabled={disabled} />
          </label>
        </div>
        <Consent name="consent" error={f.consent}>They agreed to receive emails from JCCF.</Consent>
        <Submit pending={pending} icon="add" disabled={disabled}>Add to the newsletter</Submit>
        {state?.ok && <p role="status" className="text-body-md text-[#0b5a28]">{state.ok}</p>}
        {state?.error && <p role="alert" className="text-body-md text-error">{state.error}</p>}
      </form>
    </details>
  );
}

/** A CSV of email,name: onto the newsletter, or saved as a separate list for letters. */
export function ImportContacts({ disabled }: { disabled?: boolean }) {
  const [state, action, pending] = useActionState<ImportState, FormData>(importContacts, undefined);
  const [target, setTarget] = useState<'newsletter' | 'list'>('newsletter');
  const f = state?.fields ?? {};
  const r = state?.result;
  const rejected = r?.rejected ?? state?.rejected ?? [];
  return (
    <details className="group rounded-2xl border border-outline-variant bg-surface" open={!!state}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 px-5 text-title-sm font-semibold">
        <Icon name="upload" size={20} /> Import a CSV
        <Icon name="keyboard_arrow_down" size={20} className="ml-auto transition-transform group-open:rotate-180" />
      </summary>
      <form action={action} className="flex flex-col gap-4 px-5 pb-5">
        <label className="flex flex-col gap-1.5">
          <span className="text-label-lg font-semibold">CSV file</span>
          <input name="file" type="file" accept=".csv,text/csv" required disabled={disabled} aria-invalid={!!f.file || undefined} aria-describedby="file-hint"
            className="text-body-md file:mr-3 file:h-10 file:rounded-full file:border file:border-outline-variant file:bg-surface file:px-4 file:font-semibold" />
          <span id="file-hint" className="text-body-sm text-on-surface-variant">Columns <code>email,name</code>, one person per row, with a heading row. Add a <code>first_name</code> column to greet them by name (it’s never taken from the full name). From Google Sheets or Excel: File → Download → CSV.</span>
          <Err id="file-err" msg={f.file} />
        </label>

        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-label-lg font-semibold">Add them to</legend>
          <label className="flex min-h-12 items-center gap-3 text-body-md">
            <input type="radio" name="target" value="newsletter" checked={target === 'newsletter'} onChange={() => setTarget('newsletter')} className="size-5 accent-primary" />
            The newsletter (they get every newsletter)
          </label>
          <label className="flex min-h-12 items-center gap-3 text-body-md">
            <input type="radio" name="target" value="list" checked={target === 'list'} onChange={() => setTarget('list')} className="size-5 accent-primary" />
            A separate list, for letters to this group only
          </label>
        </fieldset>
        {target === 'list' && (
          <label className="flex flex-col gap-1.5">
            <span className="text-label-lg font-semibold">List name</span>
            <input name="listName" maxLength={80} placeholder="e.g. Unit coordinators 2026/27" className={field} aria-invalid={!!f.listName || undefined} />
            <Err id="list-err" msg={f.listName} />
          </label>
        )}
        <label className="flex flex-col gap-1.5">
          <span className="text-label-lg font-semibold">Where did these addresses come from? <span className="font-normal text-on-surface-variant">(optional)</span></span>
          <input name="origin" maxLength={200} placeholder="e.g. Freshers’ registration form, Sept 2026" className={field} disabled={disabled} />
        </label>
        <Consent name="consent" error={f.consent}>These people agreed to receive emails from JCCF.</Consent>
        <Submit pending={pending} icon="upload" disabled={disabled}>{pending ? 'Importing…' : 'Import'}</Submit>

        {state?.error && <p role="alert" className="text-body-md text-error">{state.error}</p>}
        {r && (
          <div role="status" className="rounded-xl bg-surface-container p-4 text-body-md">
            <p className="font-semibold">
              {r.target === 'list'
                ? `Saved “${r.listName}” with ${r.added} ${r.added === 1 ? 'person' : 'people'}.`
                : `Added ${r.added} new subscriber${r.added === 1 ? '' : 's'}.`}
            </p>
            <ul className="mt-1 list-disc pl-5">
              {r.rejoined > 0 && <li>{r.rejoined} already in your contacts joined the newsletter.</li>}
              {r.already > 0 && <li>{r.already} were already subscribed.</li>}
              {r.optedOut > 0 && <li>{r.optedOut} unsubscribed or bounced earlier and won’t be emailed.</li>}
              {r.tooMany && <li>Only the first 5,000 rows were read. Import the rest as a second file.</li>}
            </ul>
          </div>
        )}
        {rejected.length > 0 && (
          <details className="rounded-xl border border-outline-variant">
            <summary className="flex min-h-12 cursor-pointer items-center px-4 text-label-lg font-semibold">{rejected.length} row{rejected.length === 1 ? '' : 's'} not imported</summary>
            <ul className="max-h-64 overflow-y-auto px-4 pb-3 text-body-sm">
              {rejected.slice(0, 500).map((x, i) => (
                <li key={i} className="flex gap-3 border-t border-outline-variant py-1.5">
                  {x.row > 0 && <span className="w-14 shrink-0 text-on-surface-variant">Row {x.row}</span>}
                  <span className="min-w-0 flex-1 break-all">{x.value}</span>
                  <span className="shrink-0 text-on-surface-variant">{x.reason}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </form>
    </details>
  );
}
