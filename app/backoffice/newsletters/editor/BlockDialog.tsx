'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { safeUrl } from '@/lib/newsletter/content';
import { uploadImage } from './upload';

export type DialogKind = 'link' | 'button' | 'scripture' | 'image';
export type DialogValues = Record<string, string>;

const TITLES: Record<DialogKind, string> = { link: 'Link', button: 'Button', scripture: 'Scripture', image: 'Photo' };
export const field = 'w-full rounded-lg border border-outline bg-surface px-4 py-3 text-body-lg text-on-surface outline-none focus:border-2 focus:border-primary focus:px-[15px] aria-invalid:border-error';

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-label-lg font-semibold">{label}</span>
      {children}
      {error ? <span className="text-body-sm text-error">{error}</span> : hint && <span className="text-body-sm text-on-surface-variant">{hint}</span>}
    </label>
  );
}

/** Small modal form to insert or edit a link, button, verse or photo. Esc or Cancel closes it. */
export function BlockDialog({ kind, initial, editing, canUpload, onSave, onRemove, onClose }: {
  kind: DialogKind;
  initial: DialogValues;
  editing: boolean;
  canUpload: boolean;
  onSave: (v: DialogValues) => void;
  onRemove?: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [v, setV] = useState<DialogValues>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV((x) => ({ ...x, [k]: e.target.value }));

  // Open as a modal once mounted. No close() on cleanup: that would fire onClose during React's
  // development double-mount and shut the dialog straight away. Unmounting removes it anyway.
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErrors((x) => ({ ...x, src: '' }));
    try {
      const src = await uploadImage(file);
      setV((x) => ({ ...x, src }));
    } catch (err) {
      setErrors((x) => ({ ...x, src: (err as Error).message }));
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const err: Record<string, string> = {};
    const url = (k: string) => { if (v[k]?.trim() && !safeUrl(v[k])) err[k] = 'Enter a full web address, e.g. https://jccffuta.org/programmes'; };
    if (kind === 'link') { if (!v.href?.trim()) err.href = 'Enter the web address.'; else url('href'); }
    if (kind === 'button') { if (!v.label?.trim()) err.label = 'Write what the button says.'; if (!v.url?.trim()) err.url = 'Enter where it goes.'; else url('url'); }
    if (kind === 'scripture' && !v.text?.trim()) err.text = 'Type the verse.';
    if (kind === 'image') { if (!v.src) err.src = 'Upload a photo first.'; if (!v.alt?.trim()) err.alt = 'Describe the photo for people who can’t see it.'; url('href'); }
    setErrors(err);
    if (Object.keys(err).length) return;
    const clean = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'href' || k === 'url' ? (safeUrl(x) ?? '') : x.trim()]));
    onSave(clean);
  }

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="block-dialog-title"
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl bg-surface p-0 text-on-surface shadow-xl backdrop:bg-black/40">
      <form onSubmit={submit} className="flex flex-col gap-4 p-6">
        <h2 id="block-dialog-title" className="text-title-lg font-semibold">{editing ? 'Edit' : 'Add'} {TITLES[kind].toLowerCase()}</h2>

        {kind === 'link' && (
          <Field label="Web address" error={errors.href}>
            <input autoFocus value={v.href ?? ''} onChange={set('href')} inputMode="url" placeholder="https://" className={field} aria-invalid={!!errors.href || undefined} />
          </Field>
        )}

        {kind === 'button' && (<>
          <Field label="Button text" hint="Say exactly what happens, e.g. “Register for the retreat”." error={errors.label}>
            <input autoFocus value={v.label ?? ''} onChange={set('label')} maxLength={40} className={field} aria-invalid={!!errors.label || undefined} />
          </Field>
          <Field label="Goes to" error={errors.url}>
            <input value={v.url ?? ''} onChange={set('url')} inputMode="url" placeholder="https://jccffuta.org/…" className={field} aria-invalid={!!errors.url || undefined} />
          </Field>
        </>)}

        {kind === 'scripture' && (<>
          <Field label="Verse" error={errors.text}>
            <textarea autoFocus value={v.text ?? ''} onChange={set('text')} rows={3} maxLength={400} className={field} aria-invalid={!!errors.text || undefined} />
          </Field>
          <Field label="Reference" hint="e.g. Ephesians 4:13">
            <input value={v.reference ?? ''} onChange={set('reference')} maxLength={60} className={field} />
          </Field>
        </>)}

        {kind === 'image' && (<>
          {v.src && (
            // eslint-disable-next-line @next/next/no-img-element -- remote Cloudinary preview in the admin only
            <img src={v.src} alt="" className="max-h-56 w-full rounded-xl object-cover" />
          )}
          <Field label={v.src ? 'Replace the photo' : 'Photo'} hint={canUpload ? 'JPG or PNG, up to 10 MB. It’s resized for email automatically.' : undefined} error={errors.src}>
            <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" onChange={onFile} disabled={!canUpload || uploading}
              className="text-body-md file:mr-3 file:h-10 file:rounded-full file:border file:border-outline-variant file:bg-surface file:px-4 file:font-semibold" />
          </Field>
          {!canUpload && <p className="text-body-sm text-on-tertiary-container">Uploads need Cloudinary keys (SETUP.md, Cloudinary).</p>}
          {uploading && <p role="status" className="flex items-center gap-2 text-body-md"><Icon name="progress_activity" size={20} className="animate-spin" /> Uploading…</p>}
          <Field label="Describe the photo" hint="Read aloud to people using screen readers, and shown when images are off." error={errors.alt}>
            <input value={v.alt ?? ''} onChange={set('alt')} maxLength={200} placeholder="e.g. Students worshipping at the combined service" className={field} aria-invalid={!!errors.alt || undefined} />
          </Field>
          <Field label="Link (optional)" hint="Where tapping the photo goes." error={errors.href}>
            <input value={v.href ?? ''} onChange={set('href')} inputMode="url" placeholder="https://" className={field} aria-invalid={!!errors.href || undefined} />
          </Field>
        </>)}

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button disabled={uploading} className="state-layer inline-flex h-10 items-center rounded-full bg-primary px-5 text-label-lg font-semibold text-on-primary disabled:opacity-50">{editing ? 'Save' : 'Add'}</button>
          <button type="button" onClick={() => ref.current?.close()} className="state-layer inline-flex h-10 items-center rounded-full px-4 text-label-lg font-semibold text-primary">Cancel</button>
          {editing && onRemove && (
            <button type="button" onClick={onRemove} className="state-layer ml-auto inline-flex h-10 items-center gap-1 rounded-full px-4 text-label-lg font-semibold text-error">
              <Icon name="delete" size={20} /> Remove
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
