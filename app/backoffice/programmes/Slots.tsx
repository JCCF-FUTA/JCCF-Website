'use client';

import { useActionState, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { formatDuration } from '@/lib/sermons/audio-rules';
import { AudioUpload } from '../sermons/AudioUpload';
import { Field, fieldClass, FormErrors } from '../form-kit';
import { AdminButton, Notice, StatusPill } from '../ui';
import { saveMinisters, saveSlotSermon, type FormState } from './actions';
import type { SlotSermon } from './data';

export type SlotView = {
  key: string; label: string; date: string | null; ministerName: string; ministerTitle: string;
  unlocked: boolean; unlocksOn: string; sermon: SlotSermon | null;
};
export type DayRow = { day: number; date: string; label: string; sermon: boolean };

const nice = (d: string | null) => (d ? new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`)) : '');

/** Plan the ministers (any time). By-day programmes show every day; the no-sermon ones greyed. */
export function MinistersForm({ programmeId, slots, days }: { programmeId: string; slots: SlotView[]; days: DayRow[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveMinisters, undefined);
  const byDay = new Map(slots.map((s) => [s.label, s]));
  const rows: ({ kind: 'slot'; s: SlotView } | { kind: 'off'; d: DayRow })[] = days.length
    ? days.map((d) => (d.sermon && byDay.get(`Day ${d.day}`) ? { kind: 'slot' as const, s: byDay.get(`Day ${d.day}`)! } : { kind: 'off' as const, d }))
    : slots.map((s) => ({ kind: 'slot' as const, s }));
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="_id" value={programmeId} />
      <FormErrors errors={state?.errors} />
      {state?.ok && <Notice>{state.ok}</Notice>}
      <ul className="flex flex-col divide-y divide-outline-variant">
        {rows.map((r) => r.kind === 'off' ? (
          <li key={`off-${r.d.day}`} className="flex flex-wrap items-center gap-x-3 py-3 text-on-surface-variant">
            <span className="w-32 font-semibold">{r.d.label.split(':')[0]}</span>
            <span className="text-body-sm">{nice(r.d.date)}</span>
            <span className="text-body-md">{r.d.label.includes(':') ? r.d.label.split(':')[1].trim() : 'No sermon'}: no sermon</span>
          </li>
        ) : (
          <li key={r.s.key} className="grid gap-2 py-3 medium:grid-cols-[8rem_1fr_10rem] medium:items-end">
            <div>
              <p className="font-semibold">{r.s.label}</p>
              {r.s.date && <p className="text-body-sm text-on-surface-variant">{nice(r.s.date)}</p>}
            </div>
            <Field label="Minister"><input name={`name-${r.s.key}`} defaultValue={r.s.ministerName} maxLength={120} placeholder="e.g. A. B. Name" className={fieldClass} /></Field>
            <Field label="Title"><input name={`title-${r.s.key}`} defaultValue={r.s.ministerTitle} maxLength={60} placeholder="Pastor, Rev., Dr" className={fieldClass} /></Field>
          </li>
        ))}
      </ul>
      <div><AdminButton icon="check" variant="outlined" disabled={pending}>{pending ? 'Saving…' : 'Save ministers'}</AdminButton></div>
    </form>
  );
}

/** One slot's sermon. Locked (with the date it opens) until the slot's day has passed. */
export function SlotSermonForm({ programmeId, slot, programmeTitle }: { programmeId: string; slot: SlotView; programmeTitle: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveSlotSermon, undefined);
  const s = slot.sermon;
  const [title, setTitle] = useState(s?.title ?? '');
  const [audioUrl, setAudioUrl] = useState(s?.audioUrl ?? '');
  const [sizeMb, setSizeMb] = useState(s?.audioSizeMb ? String(s.audioSizeMb) : '');
  const [duration, setDuration] = useState(s?.durationSec ? formatDuration(s.durationSec) : '');
  const [uploading, setUploading] = useState(false);
  const who = [slot.ministerTitle, slot.ministerName].filter(Boolean).join(' ');

  return (
    <details id={`slot-${slot.key}`} className="scroll-mt-24 rounded-2xl border border-outline-variant bg-surface p-4" open={slot.unlocked && !s}>
      <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-semibold">{slot.label}</span>
        {who && <span className="text-body-md text-on-surface-variant">{who}</span>}
        {s ? <StatusPill tone="ok">Sermon added</StatusPill> : slot.unlocked ? <StatusPill tone="warn">Sermon to add</StatusPill> : <StatusPill tone="off">Opens {nice(slot.unlocksOn)}</StatusPill>}
      </summary>
      {!slot.unlocked ? (
        <p className="mt-3 flex items-center gap-2 text-body-md text-on-surface-variant"><Icon name="lock" size={20} /> You can add this sermon from {nice(slot.unlocksOn)}. Plan the minister above any time.</p>
      ) : (
        <form action={action} className="mt-4 flex flex-col gap-4">
          <input type="hidden" name="_id" value={programmeId} />
          <input type="hidden" name="slotKey" value={slot.key} />
          <FormErrors errors={state?.errors} />
          {state?.ok && <Notice>{state.ok}</Notice>}
          <Field label="Sermon title" required><input name="title" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={160} className={fieldClass} /></Field>
          <div className="grid gap-4 medium:grid-cols-[1fr_10rem]">
            <Field label="Minister" hint="Filled in from the plan."><input name="preacher" defaultValue={s?.preacher ?? slot.ministerName} maxLength={120} className={fieldClass} /></Field>
            <Field label="Title"><input name="ministerTitle" defaultValue={s?.ministerTitle ?? slot.ministerTitle} maxLength={60} className={fieldClass} /></Field>
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-label-lg font-semibold">Audio</span>
            <AudioUpload
              title={title || `${programmeTitle} ${slot.label}`}
              date={slot.date ?? new Date().toISOString().slice(0, 10)}
              onBusyChange={setUploading}
              onUploaded={(a) => { setAudioUrl(a.url); setSizeMb(String(a.sizeMb)); if (a.durationSec) setDuration(formatDuration(a.durationSec)); }}
            />
          </div>
          <Field label="Audio link" hint="Filled in by the upload, or paste any https link to an MP3."><input name="audioUrl" value={audioUrl} onChange={(e) => setAudioUrl(e.target.value)} inputMode="url" className={fieldClass} /></Field>
          {audioUrl && <audio controls preload="none" src={audioUrl} className="w-full" aria-label="Check the audio" />}
          <div className="grid gap-4 medium:grid-cols-2">
            <Field label="Length" hint="e.g. 52:10"><input name="duration" value={duration} onChange={(e) => setDuration(e.target.value)} className={fieldClass} /></Field>
            <Field label="File size (MB)"><input name="audioSizeMb" value={sizeMb} onChange={(e) => setSizeMb(e.target.value)} inputMode="decimal" className={fieldClass} /></Field>
          </div>
          <Field label="YouTube link"><input name="youtube" defaultValue={s?.youtubeId ? `https://youtu.be/${s.youtubeId}` : ''} placeholder="https://youtu.be/…" inputMode="url" className={fieldClass} /></Field>
          <Field label="Telegram link" hint="Shown as “Listen on Telegram”, e.g. https://t.me/jccffuta/123"><input name="telegramUrl" defaultValue={s?.telegramUrl ?? ''} placeholder="https://t.me/…" inputMode="url" className={fieldClass} /></Field>
          <Field label="Short notes"><textarea name="notes" rows={3} defaultValue={s?.notes ?? ''} className={fieldClass} /></Field>
          <div><AdminButton icon="check" disabled={pending || uploading}>{pending ? 'Saving…' : uploading ? 'Wait for the upload…' : s ? 'Save sermon' : 'Add sermon'}</AdminButton></div>
        </form>
      )}
    </details>
  );
}
