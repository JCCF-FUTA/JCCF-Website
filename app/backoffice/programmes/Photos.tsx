'use client';

import { useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { cn } from '@/lib/cn';
import { fieldClass } from '../form-kit';
import { AdminButton, Notice } from '../ui';
import { photoTicket, savePhotos } from './actions';
import type { GalleryPhoto } from './data';

const MAX_SIDE = 2000;

/** A photo at most 2000px on its longest side, as a JPEG (keeps uploads small for the Cloudinary free plan). */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Couldn’t read the picture.'))), 'image/jpeg', 0.82));
}

/**
 * Upload photos: pick several or drop them here. Each is shrunk in the browser, then sent straight to
 * Cloudinary. Add captions, drag (or use the arrows) to reorder, mark one as the cover, then Save.
 */
export function Photos({ programmeId, initial }: { programmeId: string; initial: GalleryPhoto[] }) {
  const [photos, setPhotos] = useState<GalleryPhoto[]>(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const change = (next: GalleryPhoto[]) => { setPhotos(next); setDirty(true); };

  async function upload(files: FileList | File[]) {
    const list = [...files].filter((f) => f.type.startsWith('image/'));
    if (!list.length) return;
    setMsg(null);
    const added: GalleryPhoto[] = [];
    for (const [i, f] of list.entries()) {
      setBusy(`Uploading ${i + 1} of ${list.length}…`);
      try {
        const ticket = await photoTicket(programmeId);
        if (!ticket.ok) throw new Error(ticket.error);
        const body = new FormData();
        for (const [k, v] of Object.entries(ticket.fields)) body.append(k, v);
        body.append('file', await shrink(f), f.name.replace(/\.\w+$/, '') + '.jpg');
        const res = await fetch(ticket.url, { method: 'POST', body });
        const out = (await res.json()) as { secure_url?: string; public_id?: string; width?: number; height?: number; error?: { message?: string } };
        if (!res.ok || !out.secure_url) throw new Error(out.error?.message ?? 'Cloudinary didn’t take it.');
        added.push({ _key: `p${Date.now().toString(36)}${i}`, url: out.secure_url, publicId: out.public_id, width: out.width, height: out.height, caption: '' });
      } catch (e) {
        setMsg({ tone: 'error', text: `${f.name}: ${e instanceof Error ? e.message : 'upload failed'}` });
      }
    }
    setBusy(null);
    if (added.length) {
      change([...photos, ...added]);
      setMsg({ tone: 'info', text: `${added.length} uploaded. Add captions if you like, then press Save photos.` });
    }
  }

  async function save() {
    setBusy('Saving…');
    const r = await savePhotos(programmeId, photos);
    setBusy(null);
    if (r.ok) { setDirty(false); setMsg({ tone: 'info', text: 'Photos saved. They’re on the programme’s page within a minute.' }); }
    else setMsg({ tone: 'error', text: r.error ?? 'Couldn’t save.' });
  }

  const move = (from: number, to: number) => {
    if (to < 0 || to >= photos.length || from === to) return;
    const next = [...photos];
    const [p] = next.splice(from, 1);
    next.splice(to, 0, p);
    change(next);
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); setOver(false); upload(e.dataTransfer.files); } }}
        className={cn('flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed p-6 text-center', over ? 'border-primary bg-primary-container/40' : 'border-outline-variant')}
      >
        <Icon name="photo_library" size={32} className="text-on-surface-variant" />
        <p className="text-body-md">Drop photos here, or</p>
        <input ref={input} type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { if (e.target.files) upload(e.target.files); e.target.value = ''; }} />
        <AdminButton type="button" variant="outlined" icon="upload" onClick={() => input.current?.click()} disabled={!!busy}>Choose photos</AdminButton>
        <p className="text-body-sm text-on-surface-variant">Each is shrunk to at most 2000 pixels before it’s sent.</p>
      </div>
      {busy && <p role="status" className="text-body-md text-on-surface-variant">{busy}</p>}
      {msg && <Notice tone={msg.tone === 'error' ? 'error' : 'info'}>{msg.text}</Notice>}
      {photos.length > 0 && (
        <ul className="grid gap-3 medium:grid-cols-2 expanded:grid-cols-3">
          {photos.map((p, i) => (
            <li key={p._key} draggable onDragStart={() => setDrag(i)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (drag !== null) move(drag, i); setDrag(null); }}
              className={cn('flex flex-col gap-2 rounded-xl border bg-surface p-2', p.cover ? 'border-primary' : 'border-outline-variant')}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url.replace('/image/upload/', '/image/upload/c_fill,w_480,h_320,f_auto,q_auto/')} alt={p.caption || ''} className="aspect-[3/2] w-full rounded-lg object-cover" loading="lazy" />
              <input value={p.caption ?? ''} onChange={(e) => change(photos.map((x) => (x._key === p._key ? { ...x, caption: e.target.value } : x)))} maxLength={200} placeholder="Caption (optional)" aria-label={`Caption for photo ${i + 1}`} className={fieldClass} />
              <div className="flex flex-wrap items-center gap-1">
                <label className="mr-auto flex min-h-10 items-center gap-2 text-body-sm">
                  <input type="radio" name="cover" checked={!!p.cover} onChange={() => change(photos.map((x) => ({ ...x, cover: x._key === p._key })))} className="size-5 accent-primary" /> Cover
                </label>
                <button type="button" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label="Move earlier" className="state-layer inline-flex size-10 items-center justify-center rounded-full disabled:opacity-40"><Icon name="arrow_back" size={20} /></button>
                <button type="button" onClick={() => move(i, i + 1)} disabled={i === photos.length - 1} aria-label="Move later" className="state-layer inline-flex size-10 items-center justify-center rounded-full disabled:opacity-40"><Icon name="arrow_forward" size={20} /></button>
                <button type="button" onClick={() => { if (confirm('Take this photo off the programme’s page?')) change(photos.filter((x) => x._key !== p._key)); }} aria-label="Take off the page" className="state-layer inline-flex size-10 items-center justify-center rounded-full text-error"><Icon name="delete" size={20} /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {(dirty || photos.length > 0) && <div><AdminButton type="button" icon="check" onClick={save} disabled={!!busy || !dirty}>{dirty ? 'Save photos' : 'Saved'}</AdminButton></div>}
    </div>
  );
}
