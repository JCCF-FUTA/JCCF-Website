'use client';

import { useId } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import { maxDay, MONTHS } from '@/lib/contacts/birthday';
import { LIMITS, type Contact } from '@/lib/contacts/fields';

/** Form pieces shared by the contact list pages (add, edit, import). */

export const field = 'w-full rounded-lg border border-outline bg-surface px-3 py-2.5 text-body-lg text-on-surface outline-none focus:border-2 focus:border-primary focus:px-[11px] aria-invalid:border-error disabled:opacity-60';

export function Err({ msg }: { msg?: string }) {
  return msg ? <span role="alert" className="text-body-sm text-error">{msg}</span> : null;
}

export function Submit({ pending, icon = 'check', children, disabled }: { pending: boolean; icon?: string; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button disabled={pending || disabled} className="state-layer inline-flex h-11 items-center gap-1.5 self-start rounded-full bg-primary px-5 text-label-lg font-semibold text-on-primary disabled:opacity-50">
      <Icon name={pending ? 'progress_activity' : icon} size={20} className={pending ? 'animate-spin' : undefined} />
      {children}
    </button>
  );
}

/** Result line under a form. */
export function Result({ state }: { state?: { error?: string; ok?: string } }) {
  if (state?.error) return <p role="alert" className="text-body-md text-error">{state.error}</p>;
  if (state?.ok) return <p role="status" className="flex items-center gap-1.5 text-body-md text-[#0b5a28]"><Icon name="check_circle" size={20} /> {state.ok}</p>;
  return null;
}

function Labelled({ label, hint, error, children, className }: { label: string; hint?: string; error?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn('flex flex-col gap-1.5', className)}>
      <span className="text-label-lg font-semibold">{label}{hint && <span className="font-normal text-on-surface-variant"> {hint}</span>}</span>
      {children}
      <Err msg={error} />
    </label>
  );
}

/** Day and month (never a year). Both or neither. */
export function BirthdayFields({ day, month, error, onChange }: { day?: number | null; month?: number | null; error?: string; onChange?: (day: number | null, month: number | null) => void }) {
  const id = useId();
  const controlled = !!onChange;
  // Uncontrolled forms show 31 days whatever the month (the server checks the date).
  const days = Array.from({ length: controlled && month ? maxDay(month) : 31 }, (_, i) => i + 1);
  return (
    <fieldset className="flex flex-col gap-1.5" aria-describedby={`${id}-hint`}>
      <legend className="mb-1.5 text-label-lg font-semibold">Birthday <span className="font-normal text-on-surface-variant">(optional)</span></legend>
      <div className="grid grid-cols-[6rem_1fr] gap-3">
        <select name="birthday_day" aria-label="Day" aria-invalid={!!error || undefined} className={field}
          {...(controlled ? { value: day ?? '', onChange: (e) => onChange(e.target.value ? Number(e.target.value) : null, month ?? null) } : { defaultValue: day ?? '' })}>
          <option value="">Day</option>
          {days.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        <select name="birthday_month" aria-label="Month" aria-invalid={!!error || undefined} className={field}
          {...(controlled ? { value: month ?? '', onChange: (e) => onChange(day ?? null, e.target.value ? Number(e.target.value) : null) } : { defaultValue: month ?? '' })}>
          <option value="">Month</option>
          {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
      </div>
      <span id={`${id}-hint`} className="text-body-sm text-on-surface-variant">Day and month only. The year is never kept.</span>
      <Err msg={error} />
    </fieldset>
  );
}

/** Name, email, phone, fellowship, birthday and notes. */
export function ContactFields({ value, errors = {} }: { value?: Partial<Contact>; errors?: Record<string, string> }) {
  return (
    <div className="grid gap-4 medium:grid-cols-2">
      <Labelled label="Full name" error={errors.full_name} className="medium:col-span-2">
        <input name="full_name" required maxLength={LIMITS.name} defaultValue={value?.full_name ?? ''} autoComplete="off" aria-invalid={!!errors.full_name || undefined} className={field} />
      </Labelled>
      <Labelled label="Email" hint="(optional)" error={errors.email}>
        <input name="email" type="email" maxLength={LIMITS.email} defaultValue={value?.email ?? ''} autoComplete="off" aria-invalid={!!errors.email || undefined} className={field} />
      </Labelled>
      <Labelled label="Phone" hint="(optional)">
        <input name="phone" type="tel" maxLength={LIMITS.phone} defaultValue={value?.phone ?? ''} autoComplete="off" className={field} />
      </Labelled>
      <Labelled label="Fellowship" hint="(optional)">
        <input name="fellowship" maxLength={LIMITS.fellowship} defaultValue={value?.fellowship ?? ''} autoComplete="off" className={field} />
      </Labelled>
      <BirthdayFields day={value?.birthday_day} month={value?.birthday_month} error={errors.birthday} />
      <Labelled label="Notes" hint="(optional, only executives see them)" className="medium:col-span-2">
        <textarea name="notes" rows={2} maxLength={LIMITS.notes} defaultValue={value?.notes ?? ''} className={field} />
      </Labelled>
    </div>
  );
}

/** Position (free text, with suggestions), session and current/past for one list entry. */
export function MembershipFields({ suggestions, value, idPrefix }: { suggestions: string[]; value?: { position?: string | null; session?: string | null; is_current?: boolean }; idPrefix: string }) {
  const listId = `${idPrefix}-positions`;
  return (
    <div className="grid gap-4 medium:grid-cols-[1fr_12rem_auto] medium:items-end">
      <Labelled label="Position" hint="(optional)">
        <input name="position" list={listId} maxLength={LIMITS.position} defaultValue={value?.position ?? ''} autoComplete="off" className={field} />
        <datalist id={listId}>{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
      </Labelled>
      <Labelled label="Session" hint="(optional)">
        <input name="session" maxLength={LIMITS.session} placeholder="2025/2026" defaultValue={value?.session ?? ''} autoComplete="off" className={field} />
      </Labelled>
      <label className="flex min-h-12 items-center gap-3 text-body-md">
        <input type="checkbox" name="is_current" defaultChecked={value?.is_current ?? true} className="size-5 shrink-0 accent-primary" />
        Current
      </label>
    </div>
  );
}

/** What was typed, as sent back with an error, to fill the form again. */
export function contactFromValues(v?: Record<string, string>): Partial<Contact> | undefined {
  if (!v) return undefined;
  const n = (s?: string) => (s ? Number(s) : null);
  return { full_name: v.full_name, email: v.email, phone: v.phone, fellowship: v.fellowship, notes: v.notes, birthday_day: n(v.birthday_day), birthday_month: n(v.birthday_month) };
}
export function membershipFromValues(v?: Record<string, string>) {
  return v ? { position: v.position, session: v.session, is_current: v.is_current === 'on' } : undefined;
}
