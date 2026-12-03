'use client';

import { startTransition, useActionState, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import type { EditableFellowship } from '@/lib/types';
import { saveFellowship, type FellowshipFormState } from './actions';

const field = 'w-full rounded-lg border border-outline bg-surface px-4 py-3 text-body-lg text-on-surface outline-none focus:border-2 focus:border-primary focus:px-[15px] disabled:opacity-60';

/** Shrink a photo in the browser so several fit in one upload (Vercel caps a request at 4.5 MB). */
async function shrink(file: File, max: number): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.webp', { type: 'image/webp' });
  } catch {
    return file; // unusual format: send as is, the server checks the size
  }
}

const meetingLines = (m: EditableFellowship['meetings']) =>
  (m ?? []).map((x) => [x.day, x.time, x.label].filter(Boolean).join(' ')).join('\n');

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-label-lg font-semibold">{label}</span>
      {children}
      {hint && <span className="text-body-sm text-on-surface-variant">{hint}</span>}
    </label>
  );
}

function Section({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-5 rounded-2xl border border-outline-variant bg-surface p-5 medium:p-6">
      <legend className="sr-only">{title}</legend>
      <div>
        <h2 className="text-title-md font-semibold">{title}</h2>
        {intro && <p className="text-body-md text-on-surface-variant">{intro}</p>}
      </div>
      {children}
    </fieldset>
  );
}

const LINKS: { name: string; label: string; key: keyof EditableFellowship }[] = [
  { name: 'whatsapp_link', label: 'WhatsApp link', key: 'whatsapp' },
  { name: 'instagram', label: 'Instagram', key: 'instagram' },
  { name: 'facebook', label: 'Facebook', key: 'facebook' },
  { name: 'youtube', label: 'YouTube', key: 'youtube' },
  { name: 'tiktok', label: 'TikTok', key: 'tiktok' },
  { name: 'x', label: 'X (Twitter)', key: 'x' },
  { name: 'telegram', label: 'Telegram', key: 'telegram' },
  { name: 'website', label: 'Website', key: 'website' },
];

/** Add or edit one fellowship. Field names match the spreadsheet columns (content/fellowships.csv). */
export function FellowshipForm({ f, canSave }: { f?: EditableFellowship; canSave: boolean }) {
  const [state, action, pending] = useActionState<FellowshipFormState, FormData>(saveFellowship, undefined);
  const [preparing, setPreparing] = useState(false);
  const busy = pending || preparing;
  const off = !canSave;
  const v = (k: keyof EditableFellowship) => (typeof f?.[k] === 'string' ? (f[k] as string) : '');

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPreparing(true);
    try {
      const logo = form.get('logo');
      form.delete('logo');
      if (logo instanceof File && logo.size) form.append('logo', await shrink(logo, 512));
      const photos = form.getAll('photos').filter((p): p is File => p instanceof File && p.size > 0);
      form.delete('photos');
      for (const p of photos) form.append('photos', await shrink(p, 1600));
    } finally {
      setPreparing(false);
    }
    startTransition(() => action(form));
  }

  const photos = [
    ...(f?.mainPhotoUrl ? [{ _key: '__main', url: f.mainPhotoUrl, main: true }] : []),
    ...(f?.photos ?? []).map((p) => ({ ...p, main: false })),
  ];

  return (
    <form onSubmit={onSubmit} className="flex max-w-3xl flex-col gap-6">
      {f?._id && <input type="hidden" name="_id" value={f._id} />}

      <Section title="The basics">
        <div className="grid gap-5 medium:grid-cols-[2fr_1fr]">
          <Field label="Full name">
            <input name="name" required maxLength={120} defaultValue={v('name')} disabled={off} className={field} placeholder="Christ Apostolic Church Campus Fellowship" />
          </Field>
          <Field label="Short name" hint={f ? undefined : 'Sets the page address, e.g. /fellowships/caccf'}>
            <input name="short_name" maxLength={30} defaultValue={v('shortName')} disabled={off} className={field} placeholder="CACCF" />
          </Field>
        </div>
        <div className="grid gap-5 medium:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <span className="text-label-lg font-semibold">Kind</span>
            <div className="flex flex-wrap gap-2">
              {[['fellowship', 'Fellowship'], ['group', 'Christian group']].map(([value, label]) => (
                <label key={value} className="state-layer inline-flex h-12 cursor-pointer items-center gap-2 rounded-full border border-outline-variant px-4 has-checked:border-primary has-checked:bg-primary-container">
                  <input type="radio" name="type" value={value} defaultChecked={(f?.type ?? 'fellowship') === value} disabled={off} className="accent-primary" /> {label}
                </label>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-label-lg font-semibold">On the website</span>
            <div className="flex flex-wrap gap-2">
              {[['active', 'Shown'], ['inactive', 'Hidden']].map(([value, label]) => (
                <label key={value} className="state-layer inline-flex h-12 cursor-pointer items-center gap-2 rounded-full border border-outline-variant px-4 has-checked:border-primary has-checked:bg-primary-container">
                  <input type="radio" name="status" value={value} defaultChecked={(f?.status ?? 'active') === value} disabled={off} className="accent-primary" /> {label}
                </label>
              ))}
            </div>
          </div>
        </div>
        <Field label="About" hint="Leave a blank line between paragraphs.">
          <textarea name="description" rows={5} maxLength={4000} defaultValue={v('description')} disabled={off} className={field} />
        </Field>
        <Field label="Brief history" hint="Optional.">
          <textarea name="history" rows={4} maxLength={4000} defaultValue={v('history')} disabled={off} className={field} />
        </Field>
      </Section>

      <Section title="Meetings" intro="What students see in “When they meet” and in the day finder.">
        <Field label="Meeting times" hint="One per line: day, time, then what it is. e.g. “Sunday 8:00 AM Service” or “Wednesday 5:00–7:00 PM Bible Study”.">
          <textarea name="meetings" rows={4} defaultValue={meetingLines(f?.meetings)} disabled={off} className={`${field} font-[inherit]`} placeholder={'Sunday 8:00 AM Service\nWednesday 5:00 PM Bible Study'} />
        </Field>
        <Field label="Venue">
          <input name="venue" maxLength={160} defaultValue={v('venue')} disabled={off} className={field} placeholder="CBN Lecture Theatre" />
        </Field>
      </Section>

      <Section title="Contact">
        <div className="grid gap-5 medium:grid-cols-2">
          <Field label="President’s name">
            <input name="president_name" maxLength={120} defaultValue={v('presidentName')} disabled={off} className={field} />
          </Field>
          <Field label="Phone" hint="More than one? Separate with “ / ”.">
            <input name="contact_phone" maxLength={80} defaultValue={v('phone')} disabled={off} className={field} inputMode="tel" placeholder="+234 801 234 5678" />
          </Field>
          <Field label="Email">
            <input name="email" type="email" maxLength={120} defaultValue={v('email')} disabled={off} className={field} />
          </Field>
        </div>
        <details className="rounded-lg bg-surface-container p-4" open={LINKS.some((l) => v(l.key))}>
          <summary className="cursor-pointer text-label-lg font-semibold">Social links and website</summary>
          <div className="mt-4 grid gap-5 medium:grid-cols-2">
            {LINKS.map((l) => (
              <Field key={l.name} label={l.label}>
                <input name={l.name} type="url" maxLength={300} defaultValue={v(l.key)} disabled={off} className={field} placeholder="https://" />
              </Field>
            ))}
          </div>
        </details>
      </Section>

      <Section title="Logo and photos" intro="Large photos are made smaller before they upload. Add a few at a time.">
        <div className="flex flex-wrap items-center gap-4">
          {f?.logoUrl && (
            <span className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-full border border-outline-variant bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.logoUrl} alt={`Current ${f.shortName ?? f.name} logo`} className="size-full object-contain p-1" />
            </span>
          )}
          <Field label={f?.logoUrl ? 'Replace logo' : 'Logo'} hint="Square works best. PNG, JPG or WebP.">
            <input name="logo" type="file" accept="image/png,image/jpeg,image/webp" disabled={off} className="text-body-md file:mr-3 file:h-10 file:rounded-full file:border file:border-outline-variant file:bg-surface file:px-4 file:font-semibold" />
          </Field>
        </div>

        {photos.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-label-lg font-semibold">Current photos</p>
            <ul className="grid grid-cols-2 gap-3 medium:grid-cols-4">
              {photos.map((p) => (
                <li key={p._key} className="flex flex-col gap-1.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt="" className="aspect-[4/3] w-full rounded-lg object-cover" />
                  {f?._id ? (
                    <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-body-sm">
                      <input type="checkbox" name="remove_photo" value={p._key} disabled={off} className="size-4 accent-primary" />
                      Remove{p.main ? ' (main photo)' : ''}
                    </label>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        )}
        <Field label="Add photos" hint="Shown on the fellowship’s page. The first one is used on its card if there’s no main photo.">
          <input name="photos" type="file" multiple accept="image/png,image/jpeg,image/webp" disabled={off} className="text-body-md file:mr-3 file:h-10 file:rounded-full file:border file:border-outline-variant file:bg-surface file:px-4 file:font-semibold" />
        </Field>
      </Section>

      {state?.errors?.length ? (
        <div role="alert" className="flex items-start gap-2 rounded-lg bg-error-container p-4 text-body-md text-on-error-container">
          <Icon name="error" size={20} className="mt-px shrink-0" />
          <ul className="flex flex-col gap-1">{state.errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      ) : null}

      <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-outline-variant bg-surface-container-low/95 py-4 backdrop-blur">
        <button type="submit" disabled={busy || off} className="state-layer inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-label-lg font-semibold text-on-primary disabled:opacity-50">
          {busy ? <Icon name="progress_activity" size={20} className="animate-spin" /> : <Icon name="check" size={20} />}
          {preparing ? 'Preparing photos…' : pending ? 'Saving…' : f ? 'Save changes' : 'Add fellowship'}
        </button>
        <p className="text-body-sm text-on-surface-variant">
          {off ? 'Saving is off until the Sanity write token is added.' : 'Goes live on the website within a few seconds.'}
        </p>
      </div>
    </form>
  );
}
