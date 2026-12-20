'use client';

import { startTransition, useActionState, useCallback, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { SETTINGS } from '@/lib/admin-content/settings-specs';
import { SPECS, type FieldSpec } from '@/lib/admin-content/specs';
import type { Raw } from '@/lib/admin-content/values';
import { Field, fieldClass, FormErrors, Section } from '../form-kit';
import { saveDoc, type DocFormState } from './actions';
import { BodyField, GroupField, ImageField, ImagesField } from './fields';

type Option = { value: string; title: string };

/**
 * The add/edit form for any type in lib/admin-content/specs.ts (and Settings, settings-specs.ts), built from
 * its fields. With `settingsAction` it has Save draft, Preview and Publish instead of one Save button.
 */
export function DocForm({ specKey, id, raw, studioOnly, canSave, refOptions = {}, settingsAction }: {
  specKey: string; id?: string; raw: Raw; studioOnly: Record<string, string[]>; canSave: boolean;
  /** ref fields: what can be picked, by field name */
  refOptions?: Record<string, Option[]>;
  settingsAction?: (state: DocFormState, form: FormData) => Promise<DocFormState>;
}) {
  const spec = SPECS[specKey] ?? SETTINGS[specKey];
  const [state, action, pending] = useActionState<DocFormState, FormData>(settingsAction ?? saveDoc.bind(null, specKey), undefined);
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
      case 'group': return <GroupField name={f.name} label={f.label} hint={f.hint} fields={f.fields ?? []} itemLabel={f.itemLabel} initial={v} disabled={off} onBusy={onBusy} />;
      case 'body': return <BodyField name={f.name} label={f.label} hint={f.hint} initial={v} studioOnly={studioOnly[f.name]} studioHref={studioHref} postBlocks={f.postBlocks} disabled={off} onBusy={onBusy} />;
      case 'boolean':
        return (
          <label className="flex min-h-12 items-center gap-3 text-bo-body">
            <input type="checkbox" name={f.name} defaultChecked={v === 'on' || v === 'true'} disabled={off} className="size-5 accent-[var(--color-primary)]"
              onChange={f.name === 'allDay' ? (e) => setAllDay(e.target.checked) : undefined} />
            {f.label}
          </label>
        );
      case 'checks': {
        const on = new Set(v.split(',').filter(Boolean));
        return (
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-bo-nav font-semibold">{f.label}</legend>
            {f.hint && <p className="mb-1 text-bo-small text-bo-ink-muted">{f.hint}</p>}
            <div className="grid gap-x-6 medium:grid-cols-2">
              {f.options?.map((o) => (
                <label key={o.value} className="flex min-h-12 items-center gap-3 text-bo-body">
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
      case 'time': control = <input {...common} type="time" defaultValue={v} />; break;
      case 'ref':
        control = (
          <select {...common} defaultValue={v}>
            <option value="">{f.required ? 'Choose…' : 'None'}</option>
            {(refOptions[f.name] ?? []).map((o) => <option key={o.value} value={o.value}>{o.title}</option>)}
          </select>
        );
        break;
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
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter); startTransition(() => action(fd)); }} className="flex flex-col gap-6">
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
      {settingsAction ? (
        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] min-[48rem]:bottom-0 -mx-4 flex flex-col gap-3 border-t border-bo-line bg-bo-surface-muted px-4 py-4  medium:mx-0 medium:rounded-bo-xl medium:border medium:px-5">
          {state?.done && (
            <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-bo-body">
              <span className="inline-flex items-center gap-1.5 font-semibold"><Icon name="check_circle" size={20} className="text-bo-brand-strong" /> Draft saved. The website hasn’t changed.</span>
              {state.preview && <a href={state.preview} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 font-semibold text-bo-brand-strong">Open the preview <Icon name="open_in_new" size={20} /></a>}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button name="intent" value="publish" disabled={off || pending || busy > 0} className="state-layer inline-flex h-12 items-center gap-2 rounded-bo-pill bg-bo-ink px-6 text-bo-nav font-semibold text-bo-on-ink disabled:opacity-50">
              {pending ? <Icon name="progress_activity" size={20} className="animate-spin" /> : <Icon name="check" size={20} />} Publish
            </button>
            <button name="intent" value="preview" disabled={off || pending || busy > 0} className="state-layer inline-flex h-12 items-center gap-2 rounded-bo-pill border border-bo-line bg-bo-surface px-5 text-bo-nav font-semibold disabled:opacity-50">
              <Icon name="visibility" size={20} /> Preview
            </button>
            <button name="intent" value="draft" disabled={off || pending || busy > 0} className="state-layer inline-flex h-12 items-center gap-2 rounded-bo-pill px-4 text-bo-nav font-semibold text-bo-brand-strong disabled:opacity-50">
              <Icon name="drafts" size={20} /> Save draft
            </button>
          </div>
          <p className="text-bo-small text-bo-ink-muted">{busy > 0 ? 'Wait for the pictures to finish uploading.' : 'Publish puts it on the website within a minute. You can undo it from History.'}</p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
        <button disabled={off || pending || busy > 0} className="state-layer inline-flex h-12 items-center gap-2 rounded-bo-pill bg-bo-ink px-6 text-bo-nav font-semibold text-bo-on-ink disabled:opacity-50">
          {pending ? <Icon name="progress_activity" size={20} className="animate-spin" /> : <Icon name="check" size={20} />}
          {id ? 'Save changes' : `Publish ${spec.label.toLowerCase()}`}
        </button>
        <span className="text-bo-small text-bo-ink-muted">{busy > 0 ? 'Wait for the pictures to finish uploading.' : 'It shows on the website within a minute.'}</span>
      </div>
      )}
    </form>
  );
}
