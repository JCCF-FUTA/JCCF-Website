'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import type { Member } from '@/lib/lists/data';
import { photoTicket, removePhoto, savePhoto } from '../list-actions';
import { closeModal, Modal } from '../Modal';
import { displayName, useUI } from './shared';

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX = 5 * 1024 * 1024;
const small = 'state-layer inline-flex h-9 items-center gap-1 rounded-bo-pill px-3 text-bo-nav font-semibold text-bo-brand-strong disabled:opacity-50';

/**
 * “Add photo” / “Change photo” and “Remove photo” on a Household Executive’s card. The file goes straight
 * from the browser to Cloudinary with a signed ticket; the original is kept and Cloudinary crops it
 * (square here, taller on the public page). Only the current generation’s photos are public.
 */
export function PhotoControls({ m }: { m: Member }) {
  const { o, say } = useUI();
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(null);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);
  if (!o.photos) return null;

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!TYPES.includes(file.type)) { say({ tone: 'error', text: 'Choose a JPEG, PNG or WebP photo.' }); return; }
    if (file.size > MAX) { say({ tone: 'error', text: `That photo is ${(file.size / 1024 / 1024).toFixed(1)} MB. The most is 5 MB: choose a smaller one.` }); return; }
    setProblem('');
    setPreview({ file, url: URL.createObjectURL(file) });
  }

  async function upload(el: HTMLElement) {
    if (!preview) return;
    setBusy(true); setProblem('');
    try {
      const ticket = await photoTicket(m.id);
      if (!ticket.ok) throw new Error(ticket.error);
      const body = new FormData();
      body.append('file', preview.file);
      for (const [k, v] of Object.entries(ticket.fields)) body.append(k, v);
      const res = await fetch(ticket.url, { method: 'POST', body });
      const json = (await res.json().catch(() => ({}))) as { public_id?: string; error?: { message?: string } };
      if (!res.ok || !json.public_id) throw new Error(`The upload didn’t work: ${json.error?.message ?? res.statusText}`);
      const saved = await savePhoto(m.id, json.public_id);
      if (!saved.ok) throw new Error(saved.error);
      say(saved);
      closeModal(el);
    } catch (err) {
      setProblem((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(el: HTMLElement) {
    setBusy(true);
    const res = await removePhoto(m.id).catch(() => ({ ok: false as const, error: 'That didn’t reach the server. Try again.' }));
    setBusy(false);
    say(res);
    if (res.ok) closeModal(el);
  }

  return (
    <span className="flex flex-wrap items-center">
      <input ref={input} type="file" accept={TYPES.join(',')} onChange={pick} className="sr-only" tabIndex={-1} aria-hidden="true" />
      <button type="button" onClick={() => input.current?.click()} className={small}>
        <Icon name="add_a_photo" size={20} /> {m.photoUrl ? 'Change photo' : 'Add photo'}<span className="sr-only"> for {m.name}</span>
      </button>
      {m.photoUrl && (
        <button type="button" onClick={() => setRemoving(true)} className={small}>
          Remove photo<span className="sr-only"> of {m.name}</span>
        </button>
      )}

      {preview && (
        <Modal title={`${m.photoUrl ? 'Change the photo' : 'Add a photo'} for ${displayName(m)}`} onClose={() => setPreview(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a local preview (blob URL) */}
          <img src={preview.url} alt={`Preview of the photo for ${m.name}`} className="aspect-square w-full max-w-64 self-center rounded-bo-xl bg-bo-surface-muted object-cover" />
          <p className="text-bo-body text-bo-ink-muted">
            The square shows how the photo is cropped here. On the public Leadership page it is shown a little taller, cropped around the face.
            Only the current generation’s photos appear on the public page.
          </p>
          {problem && <p role="alert" className="text-bo-body text-bo-danger">{problem}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={(e) => void upload(e.currentTarget)}
              className="state-layer inline-flex h-11 items-center gap-1.5 rounded-bo-pill bg-bo-ink px-5 text-bo-nav font-semibold text-bo-on-ink disabled:opacity-50">
              <Icon name={busy ? 'progress_activity' : 'check'} size={20} className={busy ? 'animate-spin' : undefined} /> {busy ? 'Uploading…' : 'Use this photo'}
            </button>
            <button type="button" disabled={busy} onClick={() => input.current?.click()}
              className="state-layer inline-flex h-11 items-center rounded-bo-pill border border-bo-line px-5 text-bo-nav font-semibold">Choose another</button>
          </div>
        </Modal>
      )}

      {removing && (
        <Modal title={`Remove the photo of ${displayName(m)}?`} onClose={() => setRemoving(false)} tone="danger">
          <p className="text-bo-body">
            The photo is deleted and can’t be brought back. {m.isCurrent ? 'The public Leadership page will show their initials instead. ' : ''}You can add a new photo any time.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={(e) => void remove(e.currentTarget)}
              className="state-layer inline-flex h-11 items-center gap-1.5 rounded-bo-pill bg-bo-danger px-5 text-bo-nav font-semibold text-bo-surface disabled:opacity-50">
              {busy && <Icon name="progress_activity" size={20} className="animate-spin" />} Remove photo
            </button>
            <button type="button" onClick={(e) => closeModal(e.currentTarget)}
              className="state-layer inline-flex h-11 items-center rounded-bo-pill px-5 text-bo-nav font-semibold text-bo-brand-strong">Keep it</button>
          </div>
        </Modal>
      )}
    </span>
  );
}
