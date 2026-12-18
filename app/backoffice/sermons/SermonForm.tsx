'use client';

import { startTransition, useActionState, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { formatDuration } from '@/lib/sermons/audio-rules';
import { Field, fieldClass, FormErrors, Section, shrinkImage } from '../form-kit';
import { AudioUpload } from './AudioUpload';
import { saveSermon, type SermonFormState } from './actions';
import type { AdminSermon } from './data';

/** Add or edit one sermon: details, the YouTube video, the audio (uploaded here) and a thumbnail. */
export function SermonForm({ s, programmes, canSave }: { s?: AdminSermon; programmes: { _id: string; title: string; start?: string }[]; canSave: boolean }) {
  const [state, action, pending] = useActionState<SermonFormState, FormData>(saveSermon, undefined);
  const [title, setTitle] = useState(s?.title ?? '');
  const [date, setDate] = useState(s?.date ?? new Date().toISOString().slice(0, 10));
  const [audioUrl, setAudioUrl] = useState(s?.audioUrl ?? '');
  const [sizeMb, setSizeMb] = useState(s?.audioSizeMb ? String(s.audioSizeMb) : '');
  const [duration, setDuration] = useState(s?.durationSec ? formatDuration(s.durationSec) : '');
  const [preparing, setPreparing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const busy = pending || preparing;
  const off = !canSave;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPreparing(true);
    try {
      const thumb = form.get('thumbnail');
      form.delete('thumbnail');
      if (thumb instanceof File && thumb.size) form.append('thumbnail', await shrinkImage(thumb, 1280));
    } finally {
      setPreparing(false);
    }
    startTransition(() => action(form));
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6">
      {s?._id && <input type="hidden" name="_id" value={s._id} />}
      <FormErrors errors={state?.errors} />

      <Section title="The sermon">
        <Field label="Title" required>
          <input name="title" required value={title} onChange={(e) => setTitle(e.target.value)} disabled={off} className={fieldClass} />
        </Field>
        <div className="grid gap-5 medium:grid-cols-2">
          <Field label="Preacher" hint="e.g. Pastor (Dr.) A. B. Name">
            <input name="preacher" defaultValue={s?.preacher} disabled={off} className={fieldClass} />
          </Field>
          <Field label="Date preached" hint="Optional. Shown on the site. Without it, the programme’s date is shown, or else the date added.">
            <input name="datePreached" type="date" defaultValue={s?.datePreached} max={new Date().toISOString().slice(0, 10)} disabled={off} className={fieldClass} />
          </Field>
          <Field label="Date added" required hint="When it was uploaded.">
            <input name="date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} disabled={off} className={fieldClass} />
          </Field>
          <Field label="Preached at (programme)" hint="Optional">
            <select name="programme" defaultValue={s?.programmeId ?? ''} disabled={off} className={fieldClass}>
              <option value="">Not at a programme</option>
              {programmes.map((p) => <option key={p._id} value={p._id}>{p.title}{p.start ? ` (${p.start.slice(0, 4)})` : ''}</option>)}
            </select>
          </Field>
          <Field label="Series" hint="Optional, e.g. Prayer and Prophetic Week 2026">
            <input name="series" defaultValue={s?.series} disabled={off} className={fieldClass} />
          </Field>
          <Field label="Scripture" hint="Optional, e.g. Ephesians 4:11–13">
            <input name="scripture" defaultValue={s?.scripture} disabled={off} className={fieldClass} />
          </Field>
          <Field label="Web address" hint={`jccffuta.org/media/… Leave empty to make it from the title.`}>
            <input name="slug" defaultValue={s?.slug} disabled={off} className={fieldClass} placeholder="from the title" />
          </Field>
        </div>
        <Field label="Short summary" hint="Optional. One or two sentences, shown on the sermon page and when the link is shared.">
          <textarea name="summary" rows={3} maxLength={300} defaultValue={s?.summary} disabled={off} className={fieldClass} />
        </Field>
      </Section>

      <Section title="Video and audio" intro="Add the YouTube video, the audio, or both.">
        <Field label="YouTube link" hint="Paste the link from YouTube’s Share button.">
          <input name="youtube" defaultValue={s?.youtubeId ? `https://youtu.be/${s.youtubeId}` : ''} disabled={off} className={fieldClass} placeholder="https://youtu.be/…" inputMode="url" />
        </Field>
        <div className="flex flex-col gap-2">
          <span className="text-label-lg font-semibold">Audio</span>
          <AudioUpload
            title={title}
            date={date}
            disabled={off || !title}
            onBusyChange={setUploading}
            onUploaded={(a) => { setAudioUrl(a.url); setSizeMb(String(a.sizeMb)); if (a.durationSec) setDuration(formatDuration(a.durationSec)); }}
          />
          {!title && !off && <span className="text-body-sm text-on-surface-variant">Type the title first: the file is named after it.</span>}
        </div>
        <Field label="Audio link" hint="Filled in by the upload. Or paste any https link to an MP3.">
          <input name="audioUrl" value={audioUrl} onChange={(e) => setAudioUrl(e.target.value)} disabled={off} className={fieldClass} inputMode="url" />
        </Field>
        {audioUrl && (
          // A quick check that the right file is attached. Nothing loads until play is pressed.
          <audio controls preload="none" src={audioUrl} className="w-full" aria-label="Check the audio" />
        )}
        <div className="grid gap-5 medium:grid-cols-2">
          <Field label="Length" hint="e.g. 52:10. Filled in by the upload.">
            <input name="duration" value={duration} onChange={(e) => setDuration(e.target.value)} disabled={off} className={fieldClass} placeholder="52:10" />
          </Field>
          <Field label="File size (MB)" hint="Shown next to Download MP3.">
            <input name="audioSizeMb" value={sizeMb} onChange={(e) => setSizeMb(e.target.value)} disabled={off} className={fieldClass} inputMode="decimal" />
          </Field>
        </div>
      </Section>

      <Section title="Thumbnail and notes">
        {s?.thumbnailUrl && (
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${s.thumbnailUrl}?w=240`} alt={s.thumbnailAlt ?? ''} className="aspect-video w-40 rounded-lg object-cover" />
            <label className="flex items-center gap-2 text-body-md"><input type="checkbox" name="removeThumbnail" disabled={off} /> Remove it</label>
          </div>
        )}
        <div className="grid gap-5 medium:grid-cols-2">
          <Field label={s?.thumbnailUrl ? 'New thumbnail' : 'Thumbnail'} hint="Optional, 16:9. Without one the YouTube picture is used.">
            <input name="thumbnail" type="file" accept="image/*" disabled={off} className={fieldClass} />
          </Field>
          <Field label="Describe the thumbnail" hint="For people who can’t see it.">
            <input name="thumbnailAlt" defaultValue={s?.thumbnailAlt} disabled={off} className={fieldClass} />
          </Field>
        </div>
        <Field label="Sermon notes" hint="Optional. Leave a blank line between paragraphs.">
          <textarea name="notes" rows={8} defaultValue={s?.notes} disabled={off} className={fieldClass} />
        </Field>
        <Field label="Telegram link" hint="Optional. Shown as “Listen on Telegram”, e.g. https://t.me/jccffuta/123">
          <input name="telegramUrl" defaultValue={s?.telegramUrl} disabled={off} className={fieldClass} placeholder="https://t.me/…" inputMode="url" />
        </Field>
        <Field label="Telegram post to show on the page" hint="Optional: the part after t.me/, e.g. jccffuta/123">
          <input name="telegramPost" defaultValue={s?.telegramPost} disabled={off} className={fieldClass} />
        </Field>
      </Section>

      <div className="flex flex-wrap items-center gap-3">
        <button disabled={off || busy || uploading} className="state-layer inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-label-lg font-semibold text-on-primary disabled:opacity-50">
          {busy ? <Icon name="progress_activity" size={20} className="animate-spin" /> : <Icon name="check" size={20} />}
          {s ? 'Save changes' : 'Publish sermon'}
        </button>
        <span className="text-body-sm text-on-surface-variant">{uploading ? 'Wait for the audio to finish uploading.' : 'It shows on the website within a minute.'}</span>
      </div>
    </form>
  );
}
