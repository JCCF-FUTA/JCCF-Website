/**
 * Building blocks for the backoffice's content forms (sermons, programmes, posts…), so every form looks and
 * behaves the same. Plain components: usable from server and client components alike.
 */

import { Field, FieldGroup, FormErrors, inputClass } from '@/components/backoffice/ui/Field';

/** Older names for the design-system fields (components/backoffice/ui/Field.tsx). */
export const fieldClass = inputClass;
export { Field, FormErrors };
export const Section = FieldGroup;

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
