'use client';

import { startTransition, useActionState, useCallback, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { SPECS, type FieldSpec } from '@/lib/admin-content/specs';
import type { Raw } from '@/lib/admin-content/values';
import { Field, fieldClass, FormErrors, Section } from '../form-kit';
import { saveDoc, type DocFormState } from './actions';
import { BodyField, ImageField, ImagesField } from './fields';

/** The add/edit form for any type in lib/admin-content/specs.ts, built from its fields. */
export function DocForm({ specKey, id, raw, studioOnly, canSave }: { specKey: string; id?: string; raw: Raw; studioOnly: Record<string, string[]>; canSave: boolean }) {
  const spec = SPECS[specKey];
  const [state, action, pending] = useActionState<DocFormState, FormData>(saveDoc.bind(null, specKey), undefined);
  const [busy, setBusy] = useState(0);
  const onBusy = useCallback((b: boolean) => setBusy((n) => Math.max(0, n + (b ? 1 : -1))), []);
  const [allDay, setAllDay] = useState(raw.allDay === 'on');
  const off = !canSave;
  const studioHref = id ? `/studio/structure/${spec.type};${id}` : '/studio';

  // Fields grouped under their section headings, in order.
  const sections: { title: string; fields: FieldSpec[] }[] = [];
  for (const f of spec.fields) {
    if (f.section || !sections.length) sections.push({ title: f.section ?? spec.label, fields: [] });
    sections.at(-1)!.fields.push(f);
  }

  const input = (f: FieldSpec) => {
    const v = raw[f.name] ?? (f.initial !== undefined ? String(f.initial) : '');
    switch (f.kind) {
      case 'image': return <ImageField name={f.name} label={f.label} initial={v} disabled={off} onBusy={onBusy} />;
      case 'images': return <ImagesField name={f.name} label={f.label} hint={f.hint} initial={v} disabled={off} onBusy={onBusy} />;
      case 'body': return <BodyField name={f.name} label={f.label} hint={f.hint} initial={v} studioOnly={studioOnly[f.name]} studioHref={studioHref} postBlocks={f.postBlocks} disabled={off} onBusy={onBusy} />;
      case 'boolean':
        return (
          <label className="flex min-h-12 items-center gap-3 text-body-lg">
            <input type="checkbox" name={f.name} defaultChecked={v === 'on' || v === 'true'} disabled={off} className="size-5 accent-[var(--color-primary)]"
              onChange={f.name === 'allDay' ? (e) => setAllDay(e.target.checked) : undefined} />
            {f.label}
          </label>
        );
      case 'checks': {
        const on = new Set(v.split(',').filter(Boolean));
        return (
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-label-lg font-semibold">{f.label}</legend>
            {f.hint && <p className="mb-1 text-body-sm text-on-surface-variant">{f.hint}</p>}
            <div className="grid gap-x-6 medium:grid-cols-2">
              {f.options?.map((o) => (
                <label key={o.value} className="flex min-h-12 items-center gap-3 text-body-lg">
                  <input type="checkbox" name={f.name} value={o.value} defaultChecked={on.has(o.value)} disabled={off} className="size-5 accent-[var(--color-primary)]" />
                  {o.title}
                </label>
              ))}
            </div>
          </fieldset>
        );
      }
    }
    let control: React.ReactNode;
    const common = { name: f.name, disabled: off, required: f.required && f.kind !== 'slug', className: fieldClass };
    switch (f.kind) {
      case 'textarea': case 'list': case 'people':
        control = <textarea {...common} rows={f.kind === 'textarea' ? 3 : 4} maxLength={f.max} defaultValue={v} />;
        break;
      case 'select':
        control = (
          <select {...common} defaultValue={v}>
            {!f.required && <option value="">Not set</option>}
            {f.options?.map((o) => <option key={o.value} value={o.value}>{o.title}</option>)}
          </select>
        );
        break;
      case 'datetime': {
        const dateOnly = Boolean(f.allDayFlag && allDay);
        // Switching "time not announced" swaps the picker; the key makes React start it afresh.
        control = <input key={dateOnly ? 'd' : 'dt'} {...common} type={dateOnly ? 'date' : 'datetime-local'} defaultValue={dateOnly ? v.slice(0, 10) : v.length === 10 ? `${v}T18:00` : v} />;
        break;
      }
      case 'date': control = <input {...common} type="date" defaultValue={v} />; break;
      case 'number': control = <input {...common} inputMode="decimal" defaultValue={v} />; break;
      case 'url': control = <input {...common} inputMode="url" placeholder="https://…" defaultValue={v} />; break;
      case 'slug': control = <input {...common} defaultValue={v} placeholder={`from the ${f.from ?? 'title'}`} />; break;
      default: control = <input {...common} defaultValue={v} />;
    }
    const hint = f.kind === 'slug' && spec.path ? <>jccffuta.org{spec.path}… {f.hint}</> : f.hint;
    return <Field label={f.label} hint={hint} required={f.required}>{control}</Field>;
  };

  return (
    // Submitted by hand (not <form action>) so a refused save keeps everything typed: React resets action forms.
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }} className="flex flex-col gap-6">
      {id && <input type="hidden" name="_id" value={id} />}
      <FormErrors errors={state?.errors} />
      {sections.map((s) => (
        <Section key={s.title} title={s.title}>
          <div className="grid gap-5 medium:grid-cols-2">
            {s.fields.map((f) => (
              <div key={f.name} className={f.half ? '' : 'medium:col-span-2'}>{input(f)}</div>
            ))}
          </div>
        </Section>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={off || pending || busy > 0} className="state-layer inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-label-lg font-semibold text-on-primary disabled:opacity-50">
          {pending ? <Icon name="progress_activity" size={20} className="animate-spin" /> : <Icon name="check" size={20} />}
          {id ? 'Save changes' : `Publish ${spec.label.toLowerCase()}`}
        </button>
        <span className="text-body-sm text-on-surface-variant">{busy > 0 ? 'Wait for the pictures to finish uploading.' : 'It shows on the website within a minute.'}</span>
      </div>
    </form>
  );
}
