'use client';

import { useActionState, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { FIELDS, LEVELS, sentenceCount } from '@/lib/scholarships/admin';
import { TYPE_LABEL, TYPES } from '@/lib/scholarships/filter';
import { sameSite } from '@/lib/scholarships/text';
import { Field, fieldClass, FormErrors } from '../form-kit';
import { AdminButton } from '../ui';
import { saveOpportunity, type FormState } from './actions';

export type OpportunityValues = {
  id?: string; type: string; title: string; sponsor: string; official_url: string; found_at_url: string; deadline: string; rolling: boolean;
  opens_on: string; levels: string[]; fields: string; min_cgpa: string; amount: string; summary: string; eligibility_notes: string; watchlist_id?: string;
  key_requirements: string; documents_required: string; how_to_apply: string;
};

/**
 * Approve a suggestion, add one by hand, or edit a live one. Type, official link, deadline (or Rolling),
 * levels and our own 2–3 sentence summary are required. It warns, as you type, when the official link is on
 * the site it was found on, and when the deadline has passed; the server checks the same rules again.
 */
export function OpportunityForm({ initial, today, submitLabel }: { initial: OpportunityValues; today: string; submitLabel: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveOpportunity, null);
  const [v, setV] = useState(initial);
  const set = <K extends keyof OpportunityValues>(k: K, value: OpportunityValues[K]) => setV((x) => ({ ...x, [k]: value }));
  const same = !!v.found_at_url && !!v.official_url && sameSite(v.official_url, v.found_at_url);
  const past = !v.rolling && !!v.deadline && v.deadline < today;
  const sentences = v.summary.trim() ? sentenceCount(v.summary) : 0;

  return (
    <form action={action} className="flex flex-col gap-5">
      {v.id && <input type="hidden" name="id" value={v.id} />}
      {v.watchlist_id && <input type="hidden" name="watchlist_id" value={v.watchlist_id} />}
      <input type="hidden" name="found_at_url" value={v.found_at_url} />
      <FormErrors errors={state?.errors} />

      <div className="grid gap-4 medium:grid-cols-[12rem_1fr]">
        <Field label="Type" required>
          <select name="type" value={v.type} onChange={(e) => set('type', e.target.value)} className={fieldClass} required>
            {TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
        </Field>
        <Field label="Title" required><input name="title" value={v.title} onChange={(e) => set('title', e.target.value)} maxLength={200} required className={fieldClass} /></Field>
      </div>
      <Field label="Sponsor" hint="Who gives it, e.g. Nigeria LNG Limited."><input name="sponsor" value={v.sponsor} onChange={(e) => set('sponsor', e.target.value)} maxLength={200} className={fieldClass} /></Field>

      <Field label="Official link" required hint={v.found_at_url ? <>The sponsor’s own page for applying, not the blog it was found on (<a href={v.found_at_url} target="_blank" rel="noopener nofollow noreferrer" className="font-semibold text-bo-brand-strong underline">open where it was found</a>).</> : 'The sponsor’s own page for applying.'}>
        <input name="official_url" type="url" inputMode="url" value={v.official_url} onChange={(e) => set('official_url', e.target.value)} placeholder="https://" required className={fieldClass} />
      </Field>
      {same && (
        <label className="flex items-start gap-3 rounded-bo-md bg-bo-warning-tint p-4 text-bo-body text-bo-warning">
          <input type="checkbox" name="confirm_same_site" className="mt-0.5 size-5 shrink-0 accent-bo-brand" />
          <span><strong>This link is on the same website it was found on.</strong> Is this the sponsor’s own site? Tick if it is: “Yes, this is the sponsor’s own site”.</span>
        </label>
      )}

      <div className="grid gap-4 medium:grid-cols-3">
        <Field label="Deadline" required={!v.rolling}>
          <input name="deadline" type="date" value={v.rolling ? '' : v.deadline} disabled={v.rolling} onChange={(e) => set('deadline', e.target.value)} className={fieldClass} />
        </Field>
        <label className="flex min-h-12 items-center gap-3 self-end pb-1 text-bo-body">
          <input type="checkbox" name="rolling" checked={v.rolling} onChange={(e) => set('rolling', e.target.checked)} className="size-5 accent-bo-brand" />
          Rolling (no deadline)
        </label>
        <Field label="Opens on" hint="If it isn’t open yet."><input name="opens_on" type="date" value={v.opens_on} onChange={(e) => set('opens_on', e.target.value)} className={fieldClass} /></Field>
      </div>
      {past && (
        <label className="flex items-start gap-3 rounded-bo-md bg-bo-warning-tint p-4 text-bo-body text-bo-warning">
          <input type="checkbox" name="confirm_past" className="mt-0.5 size-5 shrink-0 accent-bo-brand" />
          <span><strong>That deadline has already passed,</strong> so it won’t show on the site. Tick “Save anyway” to keep it.</span>
        </label>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-bo-nav font-semibold">Levels<span className="text-bo-brand-strong" aria-hidden="true"> *</span></legend>
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          {LEVELS.map((l) => (
            <label key={l} className="flex min-h-12 items-center gap-2 text-bo-body">
              <input type="checkbox" name="levels" value={l} checked={v.levels.includes(l)} onChange={(e) => set('levels', e.target.checked ? [...v.levels, l] : v.levels.filter((x) => x !== l))} className="size-5 accent-bo-brand" />
              {l === 'Any' ? 'Any level' : l}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 medium:grid-cols-3">
        <Field label="Field of study">
          <select name="fields" value={v.fields} onChange={(e) => set('fields', e.target.value)} className={fieldClass}>
            <option value="">Not stated</option>
            {FIELDS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        </Field>
        <Field label="Minimum CGPA" hint="As the sponsor writes it, e.g. 3.50."><input name="min_cgpa" value={v.min_cgpa} onChange={(e) => set('min_cgpa', e.target.value)} maxLength={120} className={fieldClass} /></Field>
        <Field label="Amount"><input name="amount" value={v.amount} onChange={(e) => set('amount', e.target.value)} maxLength={200} placeholder="e.g. ₦300,000 per year" className={fieldClass} /></Field>
      </div>

      <Field label="Summary in your own words" required hint={<>2 or 3 sentences: who it’s for and what it gives. Never paste the sponsor’s or the blog’s text. {sentences ? <span className={sentences < 2 || sentences > 3 ? 'font-semibold text-bo-danger' : ''}>({sentences} sentence{sentences === 1 ? '' : 's'})</span> : null}</>}>
        <textarea name="summary" rows={3} value={v.summary} onChange={(e) => set('summary', e.target.value)} maxLength={700} required className={fieldClass} />
      </Field>
      <Field label="Who can apply" hint="Optional: the main requirements, as read on the sponsor’s page."><textarea name="key_requirements" rows={2} value={v.key_requirements} onChange={(e) => set('key_requirements', e.target.value)} maxLength={900} className={fieldClass} /></Field>
      <Field label="Documents" hint="Optional: what applicants upload or bring."><textarea name="documents_required" rows={2} value={v.documents_required} onChange={(e) => set('documents_required', e.target.value)} maxLength={1200} className={fieldClass} /></Field>
      <Field label="How to apply" hint="Optional: the steps, in a sentence or two."><textarea name="how_to_apply" rows={2} value={v.how_to_apply} onChange={(e) => set('how_to_apply', e.target.value)} maxLength={600} className={fieldClass} /></Field>
      <Field label="Other notes" hint="Optional: age limits or anything else."><textarea name="eligibility_notes" rows={2} value={v.eligibility_notes} onChange={(e) => set('eligibility_notes', e.target.value)} maxLength={700} className={fieldClass} /></Field>

      <div className="flex flex-wrap items-center gap-3">
        <AdminButton icon="check" disabled={pending}>{pending ? 'Saving…' : submitLabel}</AdminButton>
        {pending && <Icon name="progress_activity" size={20} className="animate-spin text-bo-brand-strong" />}
      </div>
    </form>
  );
}
