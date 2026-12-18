'use client';

import { useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { BODY_HELP, makeKey } from '@/lib/admin-content/body-text';
import type { FieldSpec } from '@/lib/admin-content/specs';
import { imageUrl, KEEP, type ImageValue } from '@/lib/admin-content/values';
import { dataset, projectId } from '@/lib/sanity/env';
import { fieldClass, shrinkImage } from '../form-kit';
import { uploadImage } from './actions';

const urlOf = (ref: string, w: number) => {
  const u = imageUrl(ref, projectId, dataset);
  return u ? `${u}?w=${w}&auto=format` : '';
};

/** Shrink in the browser, then upload on its own (so a form never carries several photos in one request). */
async function send(file: File): Promise<{ ref: string } | { error: string }> {
  const small = await shrinkImage(file, 2000);
  const form = new FormData();
  form.append('file', small);
  const r = await uploadImage(form);
  return r.ok ? { ref: r.ref } : { error: r.error };
}

const smallButton = 'state-layer inline-flex h-10 items-center gap-1.5 rounded-full border border-outline-variant bg-surface px-4 text-label-lg font-semibold disabled:opacity-50';

/** One picture with its description: choose, replace or remove. The value goes in a hidden field as JSON. */
export function ImageField({ name, label, initial, disabled, onBusy, onChange }: { name?: string; label: string; initial: string; disabled?: boolean; onBusy: (b: boolean) => void; onChange?: (v: string) => void }) {
  const [img, setImgState] = useState<ImageValue | null>(() => { try { return initial ? JSON.parse(initial) : null; } catch { return null; } });
  const setImg = (v: ImageValue | null) => { setImgState(v); onChange?.(v ? JSON.stringify(v) : ''); };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);

  async function choose(file?: File) {
    if (!file) return;
    setBusy(true); onBusy(true); setError('');
    const r = await send(file);
    setBusy(false); onBusy(false);
    if ('error' in r) setError(r.error);
    else setImg({ ref: r.ref, alt: img?.alt ?? '' });
  }

  return (
    <div className="flex flex-col gap-3">
      <span className="text-label-lg font-semibold">{label}</span>
      {name && <input type="hidden" name={name} value={img ? JSON.stringify(img) : ''} />}
      <div className="flex flex-col gap-4 medium:flex-row medium:items-start">
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={urlOf(img.ref, 320)} alt="" className="aspect-[4/3] w-40 shrink-0 rounded-lg bg-surface-container object-cover" />
        ) : (
          <span className="flex aspect-[4/3] w-40 shrink-0 items-center justify-center rounded-lg border border-dashed border-outline-variant text-on-surface-variant"><Icon name="image" /></span>
        )}
        <div className="flex flex-1 flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={disabled || busy} onClick={() => input.current?.click()} className={smallButton}>
              {busy ? <Icon name="progress_activity" size={20} className="animate-spin" /> : <Icon name="upload" size={20} />}
              {busy ? 'Uploading…' : img ? 'Replace' : 'Choose a picture'}
            </button>
            {img && <button type="button" disabled={disabled || busy} onClick={() => setImg(null)} className={smallButton}><Icon name="delete" size={20} /> Remove</button>}
          </div>
          {img && (
            <label className="flex flex-col gap-1.5">
              <span className="text-body-sm font-semibold">Describe the picture <span className="text-primary" aria-hidden="true">*</span></span>
              <input value={img.alt} onChange={(e) => setImg({ ...img, alt: e.target.value })} disabled={disabled} className={fieldClass} placeholder="e.g. Students praying at the opening service" />
            </label>
          )}
          {error && <p role="alert" className="text-body-md text-error">{error}</p>}
        </div>
      </div>
      <input ref={input} type="file" accept="image/*" className="sr-only" tabIndex={-1} onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}

/** A photo gallery: add many (uploaded one after another), describe each, remove any. */
export function ImagesField({ name, label, hint, initial, disabled, onBusy }: { name: string; label: string; hint?: string; initial: string; disabled?: boolean; onBusy: (b: boolean) => void }) {
  const [list, setList] = useState<ImageValue[]>(() => { try { return initial ? JSON.parse(initial) : []; } catch { return []; } });
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);

  async function add(files: File[]) {
    if (!files.length) return;
    onBusy(true); setErrors([]);
    const failed: string[] = [];
    for (let i = 0; i < files.length; i++) {
      setProgress({ done: i, total: files.length });
      const r = await send(files[i]);
      if ('error' in r) failed.push(r.error);
      else setList((l) => [...l, { ref: r.ref, alt: '' }]);
    }
    setProgress(null); onBusy(false); setErrors(failed);
  }

  const missing = list.filter((x) => !x.alt.trim()).length;
  return (
    <div className="flex flex-col gap-3">
      <div>
        <span className="text-label-lg font-semibold">{label}</span>
        {hint && <p className="text-body-sm text-on-surface-variant">{hint}</p>}
      </div>
      <input type="hidden" name={name} value={JSON.stringify(list)} />
      {list.length > 0 && (
        <ul className="grid gap-4 medium:grid-cols-2 expanded:grid-cols-3">
          {list.map((x, i) => (
            <li key={x._key ?? x.ref + i} className="flex flex-col gap-2 rounded-xl border border-outline-variant p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={urlOf(x.ref, 480)} alt="" loading="lazy" className="aspect-[4/3] w-full rounded-lg bg-surface-container object-cover" />
              <input
                value={x.alt} disabled={disabled} aria-label={`Describe photo ${i + 1}`} placeholder="Describe the photo"
                onChange={(e) => setList((l) => l.map((y, j) => (j === i ? { ...y, alt: e.target.value } : y)))}
                className={`${fieldClass} py-2 text-body-md ${x.alt.trim() ? '' : 'border-error'}`}
              />
              <div className="flex gap-1">
                <button type="button" disabled={disabled || i === 0} onClick={() => setList((l) => { const c = [...l]; [c[i - 1], c[i]] = [c[i], c[i - 1]]; return c; })} aria-label={`Move photo ${i + 1} earlier`} className="state-layer inline-flex size-10 items-center justify-center rounded-full disabled:opacity-40"><Icon name="arrow_back" size={20} /></button>
                <button type="button" disabled={disabled || i === list.length - 1} onClick={() => setList((l) => { const c = [...l]; [c[i + 1], c[i]] = [c[i], c[i + 1]]; return c; })} aria-label={`Move photo ${i + 1} later`} className="state-layer inline-flex size-10 items-center justify-center rounded-full disabled:opacity-40"><Icon name="arrow_forward" size={20} /></button>
                <button type="button" disabled={disabled} onClick={() => setList((l) => l.filter((_, j) => j !== i))} className="state-layer ml-auto inline-flex h-10 items-center gap-1 rounded-full px-3 text-label-lg font-semibold text-error"><Icon name="delete" size={20} /> Remove</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={disabled || !!progress} onClick={() => input.current?.click()} className={smallButton}>
          {progress ? <Icon name="progress_activity" size={20} className="animate-spin" /> : <Icon name="add" size={20} />}
          {progress ? `Uploading ${progress.done + 1} of ${progress.total}…` : 'Add photos'}
        </button>
        <span className="text-body-sm text-on-surface-variant">
          {list.length} {list.length === 1 ? 'photo' : 'photos'}{missing ? ` · ${missing} still need a description` : ''}
        </span>
      </div>
      {errors.length > 0 && <ul role="alert" className="list-disc pl-5 text-body-md text-error">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
      <input ref={input} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ''; }} />
    </div>
  );
}

/** A body written as text (lib/admin-content/body-text.ts), with an Add picture button. */
export function BodyField({ name, label, hint, initial, studioOnly, studioHref, postBlocks, disabled, onBusy }: {
  name: string; label: string; hint?: string; initial: string; studioOnly?: string[]; studioHref: string; postBlocks?: boolean; disabled?: boolean; onBusy: (b: boolean) => void;
}) {
  const [text, setText] = useState(initial === KEEP ? '' : initial);
  const [pending, setPending] = useState<{ ref: string; alt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);

  if (initial === KEEP) {
    return (
      <div className="flex flex-col gap-2 rounded-xl border border-outline-variant bg-surface-container-low p-4">
        <input type="hidden" name={name} value={KEEP} />
        <span className="text-label-lg font-semibold">{label}</span>
        <p className="text-body-md">This has {studioOnly?.join(', ')}, which only the Studio can edit, so it’s left as it is when you save here.</p>
        <a href={studioHref} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-1.5 self-start text-label-lg font-semibold text-primary"><Icon name="open_in_new" size={20} /> Edit it in the Studio</a>
      </div>
    );
  }

  async function choose(f?: File) {
    if (!f) return;
    setBusy(true); onBusy(true); setError('');
    const r = await send(f);
    setBusy(false); onBusy(false);
    if ('error' in r) setError(r.error);
    else setPending({ ref: r.ref, alt: '' });
  }

  function insert() {
    if (!pending?.alt.trim()) return;
    const el = area.current;
    const at = el?.selectionStart ?? text.length;
    const line = `[image: ${pending.ref} | ${pending.alt.trim().replace(/[|\]]/g, ' ')}]`;
    const before = text.slice(0, at).replace(/\s*$/, '');
    const after = text.slice(at).replace(/^\s*/, '');
    setText(`${before}${before ? '\n\n' : ''}${line}${after ? `\n\n${after}` : ''}`);
    setPending(null);
  }

  const help = postBlocks ? BODY_HELP : BODY_HELP.slice(0, 2);
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={`f-${name}`} className="text-label-lg font-semibold">{label}</label>
      {hint && <p className="text-body-sm text-on-surface-variant">{hint}</p>}
      <textarea id={`f-${name}`} ref={area} name={name} rows={14} value={text} onChange={(e) => setText(e.target.value)} disabled={disabled} className={`${fieldClass} leading-relaxed`} />
      <details className="text-body-sm text-on-surface-variant">
        <summary className="cursor-pointer font-semibold text-on-surface">How to format</summary>
        <ul className="mt-2 flex flex-col gap-1 font-mono text-[0.8125rem]">{help.map((h) => <li key={h}>{h}</li>)}</ul>
      </details>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={disabled || busy} onClick={() => file.current?.click()} className={smallButton}>
          {busy ? <Icon name="progress_activity" size={20} className="animate-spin" /> : <Icon name="image" size={20} />} {busy ? 'Uploading…' : 'Add a picture'}
        </button>
        {error && <span role="alert" className="text-body-md text-error">{error}</span>}
      </div>
      {pending && (
        <div className="flex flex-col gap-3 rounded-xl border border-outline-variant p-3 medium:flex-row medium:items-end">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={urlOf(pending.ref, 240)} alt="" className="aspect-[4/3] w-28 rounded-lg object-cover" />
          <label className="flex flex-1 flex-col gap-1.5">
            <span className="text-body-sm font-semibold">Describe the picture</span>
            <input autoFocus value={pending.alt} onChange={(e) => setPending({ ...pending, alt: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); insert(); } }} className={fieldClass} />
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={insert} disabled={!pending.alt.trim()} className="state-layer inline-flex h-10 items-center rounded-full bg-primary px-4 text-label-lg font-semibold text-on-primary disabled:opacity-50">Put it in</button>
            <button type="button" onClick={() => setPending(null)} className={smallButton}>Cancel</button>
          </div>
        </div>
      )}
      <input ref={file} type="file" accept="image/*" className="sr-only" tabIndex={-1} onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}

type Item = Record<string, string>;

/**
 * Repeated items (live times, numbers, join steps, questions): add, fill in, move up or down, remove.
 * The list goes in a hidden field as JSON; lib/admin-content/values.ts checks each item on save.
 */
export function GroupField({ name, label, hint, fields, itemLabel = 'item', initial, disabled, onBusy }: {
  name: string; label: string; hint?: string; fields: FieldSpec[]; itemLabel?: string; initial: string; disabled?: boolean; onBusy: (b: boolean) => void;
}) {
  const [list, setList] = useState<Item[]>(() => { try { const v = JSON.parse(initial || '[]'); return Array.isArray(v) ? v.map((x: Item) => ({ ...x, _key: x._key || makeKey() })) : []; } catch { return []; } });
  const set = (i: number, k: string, v: string) => setList((l) => l.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const move = (i: number, by: number) => setList((l) => { const c = [...l]; [c[i], c[i + by]] = [c[i + by], c[i]]; return c; });
  const word = itemLabel.charAt(0).toUpperCase() + itemLabel.slice(1);

  const sub = (f: FieldSpec, x: Item, i: number) => {
    const id = `${name}-${i}-${f.name}`;
    const v = x[f.name] ?? '';
    const common = { id, disabled, className: fieldClass, value: v };
    let control: React.ReactNode;
    switch (f.kind) {
      case 'image': return <ImageField label={f.label} initial={v} disabled={disabled} onBusy={onBusy} onChange={(nv) => set(i, f.name, nv)} />;
      case 'boolean':
        return <label className="flex min-h-12 items-center gap-3 text-body-lg"><input type="checkbox" checked={v === 'on'} disabled={disabled} onChange={(e) => set(i, f.name, e.target.checked ? 'on' : '')} className="size-5 accent-[var(--color-primary)]" />{f.label}</label>;
      case 'textarea': case 'list': case 'body':
        control = <textarea {...common} rows={f.kind === 'body' ? 5 : 3} onChange={(e) => set(i, f.name, e.target.value)} />;
        break;
      case 'select':
        control = (
          <select {...common} onChange={(e) => set(i, f.name, e.target.value)}>
            <option value="">Choose…</option>
            {f.options?.map((o) => <option key={o.value} value={o.value}>{o.title}</option>)}
          </select>
        );
        break;
      case 'time': control = <input {...common} type="time" onChange={(e) => set(i, f.name, e.target.value)} />; break;
      case 'number': control = <input {...common} inputMode="decimal" onChange={(e) => set(i, f.name, e.target.value)} />; break;
      case 'url': control = <input {...common} inputMode="url" placeholder="https://…" onChange={(e) => set(i, f.name, e.target.value)} />; break;
      default: control = <input {...common} onChange={(e) => set(i, f.name, e.target.value)} />;
    }
    return (
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-body-sm font-semibold">{f.label}{f.required && <span className="text-primary" aria-hidden="true"> *</span>}</label>
        {control}
        {f.hint && <p className="text-body-sm text-on-surface-variant">{f.hint}</p>}
      </div>
    );
  };

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-label-lg font-semibold">{label}</legend>
      {hint && <p className="-mt-2 text-body-sm text-on-surface-variant">{hint}</p>}
      <input type="hidden" name={name} value={JSON.stringify(list)} />
      {list.length > 0 && (
        <ol className="flex flex-col gap-3">
          {list.map((x, i) => (
            <li key={x._key} className="flex flex-col gap-4 rounded-xl border border-outline-variant p-4">
              <div className="flex items-center gap-1">
                <span className="mr-auto text-label-lg font-semibold">{word} {i + 1}</span>
                <button type="button" disabled={disabled || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${itemLabel} ${i + 1} up`} className="state-layer inline-flex size-10 items-center justify-center rounded-full disabled:opacity-40"><Icon name="arrow_upward" size={20} /></button>
                <button type="button" disabled={disabled || i === list.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${itemLabel} ${i + 1} down`} className="state-layer inline-flex size-10 items-center justify-center rounded-full disabled:opacity-40"><Icon name="arrow_downward" size={20} /></button>
                <button type="button" disabled={disabled} onClick={() => setList((l) => l.filter((_, j) => j !== i))} className="state-layer inline-flex h-10 items-center gap-1 rounded-full px-3 text-label-lg font-semibold text-error"><Icon name="delete" size={20} /> Remove</button>
              </div>
              <div className={fields.length > 2 && fields.every((f) => !['textarea', 'list', 'body', 'image'].includes(f.kind)) ? 'grid gap-4 medium:grid-cols-3' : 'flex flex-col gap-4'}>
                {fields.map((f) => <div key={f.name}>{sub(f, x, i)}</div>)}
              </div>
            </li>
          ))}
        </ol>
      )}
      <div>
        <button type="button" disabled={disabled} onClick={() => setList((l) => [...l, { _key: makeKey() }])} className={smallButton}><Icon name="add" size={20} /> Add a {itemLabel}</button>
      </div>
    </fieldset>
  );
}
