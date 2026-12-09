/**
 * Building blocks for the backoffice's content forms (sermons, programmes, posts…), so every form looks and
 * behaves the same. Plain components: usable from server and client components alike.
 */

export const fieldClass =
  'w-full rounded-lg border border-outline bg-surface px-4 py-3 text-body-lg text-on-surface outline-none focus:border-2 focus:border-primary focus:px-[15px] disabled:opacity-60';

export function Field({ label, hint, required, children }: { label: string; hint?: React.ReactNode; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-label-lg font-semibold">{label}{required && <span className="text-primary" aria-hidden="true"> *</span>}</span>
      {children}
      {hint && <span className="text-body-sm text-on-surface-variant">{hint}</span>}
    </label>
  );
}

export function Section({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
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

export function FormErrors({ errors }: { errors?: string[] }) {
  if (!errors?.length) return null;
  return (
    <div role="alert" className="rounded-xl border border-error bg-error-container p-4 text-body-md text-on-error-container">
      <p className="font-semibold">Not saved yet:</p>
      <ul className="mt-1 list-disc pl-5">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
    </div>
  );
}

/** Shrink a photo in the browser before it's sent (Vercel caps a request at 4.5 MB). Browser only. */
export async function shrinkImage(file: File, max: number): Promise<File> {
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
