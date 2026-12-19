'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import { MAX_ONE_OFF } from '@/lib/newsletter/content';
import { FALLBACK, usesNames } from '@/lib/newsletter/personalise';
import { lagosToday, scheduleNote, scheduleProblem } from '@/lib/newsletter/schedule';
import { audienceInfo, sendNow, sendTest, type AudienceInfo } from '../send-actions';
import type { SendState } from './CampaignEditor';
import { field } from './BlockDialog';
import { plain } from './PreviewPane';

export type SavedList = { id: string; name: string; count: number };
/** A contact list (Committee of Presidents, Alumni…) with how many people on it have an email. */
export type ContactListOption = { slug: string; name: string; current: number; withPast: number };

/** Who it goes to, the test send, and the confirmed "Send now". */
export function SendPanel({ id, s, lists, contactLists, subscribers, canSend }: { id: string | null; s: SendState; lists: SavedList[]; contactLists: ContactListOption[]; subscribers: number; canSend: boolean }) {
  const router = useRouter();
  const a = s.draft.audience;
  const [oneOffs, setOneOffs] = useState(a.emails.join('\n'));
  const [info, setInfo] = useState<AudienceInfo | null>(null);
  const [test, setTest] = useState<{ busy: boolean; ok?: string; error?: string }>({ busy: false });
  const [confirm, setConfirm] = useState(false);
  const seq = useRef(0);

  // Recount after the audience changes (debounced).
  useEffect(() => {
    const n = ++seq.current;
    const t = setTimeout(async () => {
      const res = await audienceInfo(plain(a));
      if (n === seq.current) setInfo(res);
    }, 500);
    return () => clearTimeout(t);
  }, [a]);

  const set = (patch: Partial<typeof a>) => s.setAudience({ ...a, ...patch });
  const toggleList = (lid: string) => set({ lists: a.lists.includes(lid) ? a.lists.filter((x) => x !== lid) : [...a.lists, lid] });
  const chosen = (slug: string) => a.contactLists.find((c) => c.slug === slug);
  const toggleContactList = (slug: string) => set({ contactLists: chosen(slug) ? a.contactLists.filter((c) => c.slug !== slug) : [...a.contactLists, { slug, includePast: false }] });
  const setPast = (slug: string, includePast: boolean) => set({ contactLists: a.contactLists.map((c) => (c.slug === slug ? { ...c, includePast } : c)) });

  async function onTest() {
    setTest({ busy: true });
    let draftId = id;
    if (s.dirty || !id) {
      const saved = await s.save();
      if (!saved) { setTest({ busy: false, error: 'Couldn’t save the draft first. Check the message at the top of the page.' }); return; }
      draftId = saved;
    }
    if (!draftId) { setTest({ busy: false, error: 'Write a subject and message first.' }); return; }
    const res = await sendTest(draftId);
    if (res.ok) { s.markTested(); setTest({ busy: false, ok: `Test sent to ${res.to.join(', ')}. Open it on a phone and check every link.${res.skipped.length ? ` Skipped ${res.skipped.map((e) => `“${e}”`).join(', ')} in public.executives: not a real address, so fix or delete that row in Supabase.` : ''}` }); router.refresh(); }
    else setTest({ busy: false, error: res.error });
  }

  const count = info?.ok ? info.count : null;
  const picked = a.subscribers || a.lists.length > 0 || a.contactLists.length > 0 || a.emails.length > 0;
  const why = !canSend ? 'Sending needs Supabase and Brevo (BREVO_API_KEY).'
    : count === 0 ? (a.subscribers && !a.lists.length && !a.contactLists.length && !a.emails.length
      ? 'Nobody to send to: there are no active newsletter subscribers yet. Under “Who gets it”, tick a list or add addresses.'
      : 'Nobody to send to. Under “Who gets it”, tick a list or add addresses.')
    : count == null ? 'Counting recipients…'
    : '';
  const [opening, setOpening] = useState(false);

  // Unsaved changes are saved first, so what's sent is exactly what's on screen.
  async function onSend() {
    if (s.dirty || !id) {
      setOpening(true);
      const saved = await s.save();
      setOpening(false);
      if (!saved) { setTest({ busy: false, error: 'Couldn’t save the draft. Check the message at the top of the page.' }); return; }
    }
    setConfirm(true);
  }

  return (
    <>
      <section className="flex flex-col gap-4 rounded-2xl border border-outline-variant bg-surface p-5 medium:p-6">
        <h2 className="text-title-md font-semibold">Who gets it</h2>
        <label className="flex min-h-12 items-start gap-3 text-body-md">
          <input type="checkbox" checked={a.subscribers} onChange={(e) => set({ subscribers: e.target.checked })} className="mt-0.5 size-5 shrink-0 accent-primary" />
          <span><strong>All active subscribers</strong> <span className="text-on-surface-variant">({subscribers})</span></span>
        </label>
        {contactLists.length > 0 && (
          <fieldset className="flex flex-col">
            <legend className="mb-1 text-label-lg font-semibold">Contact lists</legend>
            {contactLists.map((l) => {
              const c = chosen(l.slug);
              return (
                <div key={l.slug} className="flex flex-col">
                  <label className="flex min-h-12 items-center gap-3 text-body-md">
                    <input type="checkbox" checked={!!c} onChange={() => toggleContactList(l.slug)} className="size-5 shrink-0 accent-primary" />
                    <span>{l.name} <span className="text-on-surface-variant">({c?.includePast ? l.withPast : l.current} with an email)</span></span>
                  </label>
                  {c && (
                    <div role="radiogroup" aria-label={`${l.name}: who`} className="mb-1 ml-8 flex flex-wrap gap-x-5">
                      <label className="flex min-h-10 items-center gap-2 text-body-md">
                        <input type="radio" name={`past-${l.slug}`} checked={!c.includePast} onChange={() => setPast(l.slug, false)} className="size-4 accent-primary" /> Current members only
                      </label>
                      <label className="flex min-h-10 items-center gap-2 text-body-md">
                        <input type="radio" name={`past-${l.slug}`} checked={c.includePast} onChange={() => setPast(l.slug, true)} className="size-4 accent-primary" /> Include past ({l.withPast} with an email)
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </fieldset>
        )}
        {lists.length > 0 && (
          <fieldset className="flex flex-col">
            <legend className="mb-1 text-label-lg font-semibold">Email lists</legend>
            {lists.map((l) => (
              <label key={l.id} className="flex min-h-12 items-center gap-3 text-body-md">
                <input type="checkbox" checked={a.lists.includes(l.id)} onChange={() => toggleList(l.id)} className="size-5 shrink-0 accent-primary" />
                <span>{l.name} <span className="text-on-surface-variant">({l.count})</span></span>
              </label>
            ))}
          </fieldset>
        )}
        <label className="flex flex-col gap-1.5">
          <span className="text-label-lg font-semibold">Also send to <span className="font-normal text-on-surface-variant">(optional, up to {MAX_ONE_OFF} addresses)</span></span>
          <textarea value={oneOffs} rows={3} onChange={(e) => setOneOffs(e.target.value)} onBlur={() => set({ emails: oneOffs.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean).slice(0, MAX_ONE_OFF * 2) })}
            placeholder="One email per line" className={field} />
          {info?.ok && info.invalid.length > 0 && <span className="text-body-sm text-error">Not valid, left out: {info.invalid.slice(0, 5).join(', ')}{info.invalid.length > 5 ? '…' : ''}</span>}
          {info?.ok && info.tooMany && <span className="text-body-sm text-error">Only the first {MAX_ONE_OFF} addresses are used. Import a list for more.</span>}
        </label>
        <div role="status" className="flex flex-col gap-1 rounded-xl bg-surface-container p-3 text-body-md">
          {info == null ? <p>Counting…</p> : !info.ok ? <p>{info.error}</p>
            : !picked ? <p>Nobody yet. Tick at least one group or add an address.</p>
            : <>
              <p className="font-semibold">Will actually receive: <span className="tabular-nums">{info.count}</span></p>
              <p className="text-body-sm text-on-surface-variant tabular-nums">
                Removed: {info.removed.duplicates} {info.removed.duplicates === 1 ? 'duplicate' : 'duplicates'}, {info.removed.unsubscribed} unsubscribed, {info.removed.bounced} bounced or marked as spam.
              </p>
              {info.count > 0 && <p className="text-body-sm text-on-surface-variant">{info.days > 1 ? `Goes out over ${info.days} days (${info.cap} a day; ${info.left} left today).` : 'Goes out today.'}</p>}
            </>}
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-2xl border border-outline-variant bg-surface p-5 medium:p-6">
        <h2 className="text-title-md font-semibold">Send</h2>
        <p className="text-body-md text-on-surface-variant">Optional: send a test first. It goes to the backoffice accounts with “[TEST]” in the subject, so you can check it on a phone.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onTest} disabled={test.busy || !canSend}
            className="state-layer inline-flex h-11 items-center gap-1.5 rounded-full border border-outline-variant bg-surface px-5 text-label-lg font-semibold disabled:opacity-50">
            <Icon name={test.busy ? 'progress_activity' : 'forward_to_inbox'} size={20} className={test.busy ? 'animate-spin' : undefined} />
            {s.tested ? 'Send another test' : 'Send a test'}
          </button>
          <button type="button" onClick={onSend} disabled={!!why || opening}
            className="state-layer inline-flex h-11 items-center gap-1.5 rounded-full bg-primary px-5 text-label-lg font-semibold text-on-primary disabled:opacity-50">
            <Icon name={opening ? 'progress_activity' : 'send'} size={20} className={opening ? 'animate-spin' : undefined} /> Send{count ? ` to ${count}` : ''}…
          </button>
        </div>
        {why && <p className="text-body-md text-on-surface-variant">{why}</p>}
        {s.tested && !s.dirty && <p className="flex items-center gap-1.5 text-body-md text-[#0b5a28]"><Icon name="check_circle" size={20} /> This version has been tested.</p>}
        {test.ok && <p role="status" className="text-body-md">{test.ok}</p>}
        {test.error && <p role="alert" className="text-body-md text-error">{test.error}</p>}
      </section>

      {confirm && id && info?.ok && (
        <ConfirmSend id={id} info={info} subject={s.draft.subject} named={usesNames(s.draft)} tested={s.tested} onClose={() => setConfirm(false)} onSent={() => router.refresh()} />
      )}
    </>
  );
}

function ConfirmSend({ id, info, subject, named, tested, onClose, onSent }: { id: string; info: Extract<AudienceInfo, { ok: true }>; subject: string; named: boolean; tested: boolean; onClose: () => void; onSent: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [later, setLater] = useState(false);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('18:00');
  useEffect(() => { if (ref.current && !ref.current.open) ref.current.showModal(); }, []);
  const match = Number(typed.replace(/[\s,]/g, '')) === info.count;
  const today = lagosToday();
  const problem = later ? scheduleProblem(date, time) : '';

  async function go(e: React.FormEvent) {
    e.preventDefault();
    if (!match || problem) return;
    setBusy(true);
    setError('');
    const res = await sendNow(id, info.count, later ? { date, time } : undefined);
    if (!res.ok) { setBusy(false); setError(res.error); return; }
    onSent();
  }

  return (
    <dialog ref={ref} onClose={() => !busy && onClose()} aria-labelledby="confirm-title"
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl bg-surface p-0 text-on-surface shadow-xl backdrop:bg-black/40">
      <form onSubmit={go} className="flex flex-col gap-4 p-6">
        <h2 id="confirm-title" className="text-title-lg font-semibold">Send “{subject}”?</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-body-md">
          <dt className="text-on-surface-variant">Recipients</dt><dd className="font-semibold tabular-nums">{info.count}</dd>
          <dt className="text-on-surface-variant">Timing</dt>
          <dd>{later
            ? (info.count > info.cap ? `Up to ${info.cap} at the set time, then up to ${info.cap} each morning` : 'All of it at the set time')
            : info.days > 1 ? `Over ${info.days} days: ${Math.min(info.left, info.count)} now, then up to ${info.cap} each morning` : 'All of it now'}</dd>
          <dt className="text-on-surface-variant">Test</dt>
          <dd>{tested ? 'This version was tested' : 'Not tested (optional)'}</dd>
          {named && (<>
            <dt className="text-on-surface-variant">Names</dt>
            <dd>{info.unnamed === 0 ? 'Everyone has a name on file'
              : info.unnamed === info.count ? `Nobody has a name on file, so everyone sees “${FALLBACK}”`
              : `${info.unnamed} of ${info.count} have no name on file and see “${FALLBACK}”`}</dd>
          </>)}
        </dl>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-label-lg font-semibold">When</legend>
          <div className="flex flex-wrap gap-x-6">
            <label className="flex min-h-12 items-center gap-3 text-body-md"><input type="radio" name="when" checked={!later} onChange={() => setLater(false)} className="size-5 accent-primary" /> Now</label>
            <label className="flex min-h-12 items-center gap-3 text-body-md"><input type="radio" name="when" checked={later} onChange={() => setLater(true)} className="size-5 accent-primary" /> At a set time</label>
          </div>
          {later && (
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-label-lg font-semibold">Date</span>
                  <input type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} className={field} />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-label-lg font-semibold">Time (Lagos)</span>
                  <input type="time" value={time} step={300} onChange={(e) => setTime(e.target.value)} className={field} />
                </label>
              </div>
              <p className="text-body-sm text-on-surface-variant">{date && !problem ? scheduleNote(date, time) : problem}</p>
            </div>
          )}
        </fieldset>
        <p className="text-body-md">{later ? 'You can cancel it until its day comes.' : 'This can’t be undone. Unsent emails can be cancelled later.'}</p>
        <label className="flex flex-col gap-1.5">
          <span className="text-label-lg font-semibold">Type {info.count} to confirm</span>
          <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} inputMode="numeric" className={field} />
        </label>
        {error && <p role="alert" className="text-body-md text-error">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button disabled={!match || busy || !!problem} className={cn('state-layer inline-flex h-11 items-center gap-1.5 rounded-full bg-primary px-5 text-label-lg font-semibold text-on-primary disabled:opacity-50')}>
            <Icon name={busy ? 'progress_activity' : later ? 'schedule_send' : 'send'} size={20} className={busy ? 'animate-spin' : undefined} />
            {busy ? (later ? 'Scheduling…' : 'Sending…') : later ? 'Schedule' : 'Send now'}
          </button>
          <button type="button" disabled={busy} onClick={() => ref.current?.close()} className="state-layer inline-flex h-11 items-center rounded-full px-4 text-label-lg font-semibold text-primary">Cancel</button>
        </div>
      </form>
    </dialog>
  );
}
