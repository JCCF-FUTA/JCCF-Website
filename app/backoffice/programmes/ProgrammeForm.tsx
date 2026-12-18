'use client';

import { useActionState, useState } from 'react';
import type { ProgrammeTypeDef } from '@/lib/programmes/programme-types';
import { Field, fieldClass, FormErrors } from '../form-kit';
import { AdminButton } from '../ui';
import { saveProgramme, type FormState } from './actions';

export type ProgrammeValues = {
  _id?: string; type: string; session: string; title: string; startDate: string; endDate: string; startTime: string;
  venue: string; summary: string; livestreamUrl: string; ministers: number; flyerUrl?: string | null;
};

/**
 * New programme, or "edit the group". The type decides the rest: how many ministers (one sermon slot each),
 * or one slot per sermon day, or none (Pulpit Rotation); and whether a livestream link is offered.
 */
export function ProgrammeForm({ types, initial, submitLabel }: { types: ProgrammeTypeDef[]; initial: ProgrammeValues; submitLabel: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveProgramme, undefined);
  const [typeSlug, setTypeSlug] = useState(initial.type);
  const type = types.find((t) => t.slug === typeSlug);
  return (
    <form action={action} className="flex flex-col gap-5">
      {initial._id && <input type="hidden" name="_id" value={initial._id} />}
      <FormErrors errors={state?.errors} />
      <div className="grid gap-4 medium:grid-cols-2">
        <Field label="Programme type" required>
          <select name="type" value={typeSlug} onChange={(e) => setTypeSlug(e.target.value)} required className={fieldClass}>
            <option value="">Choose…</option>
            {types.map((t) => <option key={t.slug} value={t.slug}>{t.name}</option>)}
          </select>
        </Field>
        <Field label="Session" required hint="e.g. 2026/2027"><input name="session" defaultValue={initial.session} required placeholder="2026/2027" className={fieldClass} /></Field>
      </div>
      {type && <p className="-mt-2 text-body-sm text-on-surface-variant">{type.sermonModel === 'days' ? `One minister per day, on days ${type.sermonDays.join(', ')}.${type.offDays.length ? ` ${type.offDays.map((o) => `Day ${o.day} is ${o.label.toLowerCase()}`).join('; ')}.` : ''} Day 1 is the start date.` : type.sermonModel === 'ministers' ? 'One sermon slot per minister.' : 'No sermons, ministers or livestream.'}</p>}
      <Field label="Title" required><input name="title" defaultValue={initial.title} required maxLength={120} placeholder={type ? `${type.name} ${new Date().getFullYear() + 1}` : ''} className={fieldClass} /></Field>
      <div className="grid gap-4 medium:grid-cols-3">
        <Field label="Start date" required><input name="startDate" type="date" defaultValue={initial.startDate} required className={fieldClass} /></Field>
        <Field label="End date" hint="Same as the start for one day."><input name="endDate" type="date" defaultValue={initial.endDate} className={fieldClass} /></Field>
        <Field label="Time (optional)" hint="Leave empty if not announced."><input name="startTime" type="time" defaultValue={initial.startTime} className={fieldClass} /></Field>
      </div>
      <Field label="Venue"><input name="venue" defaultValue={initial.venue} maxLength={160} className={fieldClass} /></Field>
      <Field label="Short description" hint="Up to 240 characters, for cards and previews. The full write-up and the recap go under More details.">
        <textarea name="summary" rows={3} maxLength={240} defaultValue={initial.summary} placeholder={type?.defaultDescription} className={fieldClass} />
      </Field>
      {type?.sermonModel === 'ministers' && (
        <Field label="How many ministers?" hint="Each minister gets a sermon slot. You can change this later.">
          <input name="ministers" type="number" min={1} max={10} defaultValue={initial.ministers || type.defaultMinisters || 1} className={fieldClass} />
        </Field>
      )}
      {type?.livestreamAllowed && <Field label="Livestream link (optional)"><input name="livestreamUrl" type="url" defaultValue={initial.livestreamUrl} placeholder="https://" className={fieldClass} /></Field>}
      <Field label="Flyer (optional)" hint={initial.flyerUrl ? 'A flyer is set. Choose a new picture to replace it.' : 'A picture, up to 4 MB.'}><input name="flyer" type="file" accept="image/*" className={fieldClass} /></Field>
      <div><AdminButton icon="check" disabled={pending}>{pending ? 'Saving…' : submitLabel}</AdminButton></div>
    </form>
  );
}
