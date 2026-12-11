'use client';

import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import type { Choice, DeletePreview, SeatQuestion } from '@/lib/lists/delete';
import { deleteCompletely, deletePermanently, deleteQuestion, removeFromList, restore, undoRemoval, type ActionResult } from './list-actions';
import { closeModal, Modal } from './Modal';

/**
 * The questions before anything is removed or deleted, in plain words with names and counts, and the
 * answers that offer Undo. Used on the list screens, the contact page and Recently deleted.
 */

export type Say = (r: ActionResult | { tone: 'ok' | 'error'; text: string; undo?: () => Promise<void> }) => void;

const OFFLINE = 'That didn’t reach the server. Check your connection and try again.';
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
export const theList = (name: string) => (/^(Committee|Household|JCCF)/.test(name) ? `the ${name}` : name);

function Buttons({ busy, danger, label, onGo, disabled }: { busy: boolean; danger?: boolean; label: string; onGo: (el: HTMLElement) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={busy || disabled} onClick={(e) => onGo(e.currentTarget)}
        className={cn('state-layer inline-flex h-11 items-center gap-1.5 rounded-full px-5 text-label-lg font-semibold disabled:opacity-50',
          danger ? 'bg-error text-on-error' : 'bg-primary text-on-primary')}>
        {busy && <Icon name="progress_activity" size={20} className="animate-spin" />} {label}
      </button>
      <button type="button" onClick={(e) => closeModal(e.currentTarget)} className="state-layer inline-flex h-11 items-center rounded-full px-5 text-label-lg font-semibold text-primary">Cancel</button>
    </div>
  );
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-2 rounded-xl bg-tertiary-container p-3 text-body-md text-on-tertiary-container">
      <Icon name="public" size={20} className="mt-px shrink-0" /> <span>{children}</span>
    </p>
  );
}

/**
 * “Remove from this list”. `entries`: what is being removed, each named as “Tolu Ade (President, RCF, 2026/2027)”;
 * `onPublic`: how many are on the public Leadership page now.
 */
export function RemoveDialog({ entries, listName, onPublic, onClose, say, onDone }: {
  entries: { id: string; label: string }[]; listName: string; onPublic: number; onClose: () => void; say: Say; onDone?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const one = entries.length === 1;
  async function go(el: HTMLElement) {
    setBusy(true);
    const r = await removeFromList(entries.map((e) => e.id)).catch(() => ({ ok: false as const, error: OFFLINE }));
    setBusy(false);
    closeModal(el);
    if (!r.ok) { say(r); return; }
    onDone?.();
    say({ tone: 'ok', text: r.message, undo: async () => say(await undoRemoval(r.ids).catch(() => ({ ok: false as const, error: OFFLINE }))) });
  }
  return (
    <Modal title={one ? `Remove ${entries[0].label} from ${theList(listName)}?` : `Remove ${people(entries.length)} from ${theList(listName)}?`} onClose={onClose}>
      <p className="text-body-lg">{one ? 'They stay in your contacts and on any other lists.' : 'They stay in your contacts.'} You can undo this for a few seconds afterwards.</p>
      {onPublic > 0 && <Warning>{one ? 'They are' : onPublic === entries.length ? 'They are' : `${people(onPublic)} of them are`} on the public Leadership page now. Removing takes them off it.</Warning>}
      <Buttons busy={busy} danger label={one ? 'Remove' : `Remove ${people(entries.length)}`} onGo={(el) => void go(el)} />
    </Modal>
  );
}

/** “Delete person completely”: asks the server how many lists each person is on, then asks the executive. */
export function DeleteDialog({ contactIds, onClose, say, onDone }: { contactIds: string[]; onClose: () => void; say: Say; onDone?: (ids: string[]) => void }) {
  const [preview, setPreview] = useState<DeletePreview | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const key = contactIds.join(',');
  useEffect(() => {
    let live = true;
    deleteQuestion(key.split(',')).then((r) => { if (live) { if (r.ok) setPreview(r.people); else setProblem(r.error); } }).catch(() => live && setProblem(OFFLINE));
    return () => { live = false; };
  }, [key]);

  async function go(el: HTMLElement) {
    setBusy(true);
    const r = await deleteCompletely(contactIds).catch(() => ({ ok: false as const, error: OFFLINE }));
    setBusy(false);
    closeModal(el);
    if (!r.ok) { say(r); return; }
    onDone?.(r.ids);
    say({ tone: 'ok', text: r.message, undo: async () => say(await restore(r.ids).catch(() => ({ ok: false as const, error: OFFLINE }))) });
  }

  const one = preview?.length === 1 ? preview[0] : null;
  const pub = preview?.filter((p) => p.isPublic) ?? [];
  const title = !preview ? (contactIds.length === 1 ? 'Delete this person?' : `Delete ${people(contactIds.length)}?`)
    : one ? `Delete ${one.name}?` : `Delete ${people(preview.length)}?`;
  return (
    <Modal title={title} onClose={onClose} tone="danger">
      {problem ? <p role="alert" className="text-body-md text-error">{problem}</p> : !preview ? (
        <p className="flex items-center gap-2 text-body-md text-on-surface-variant"><Icon name="progress_activity" size={20} className="animate-spin" /> Checking their lists…</p>
      ) : !preview.length ? <p className="text-body-lg">They are already in Recently deleted.</p> : (
        <>
          <p className="text-body-lg">
            {one
              ? <>They will be removed from {one.lists === 0 ? 'your contacts (they are on no list)' : one.lists === 1 ? 'the 1 list they are on' : `all ${one.lists} lists they are on`} and moved to Recently deleted for 30 days.</>
              : <>They will be removed from every list they are on ({preview.reduce((s, p) => s + p.lists, 0)} list places in all) and moved to Recently deleted for 30 days.</>}
            {' '}You can restore them until then.
          </p>
          {pub.length > 0 && <Warning>Deleting will also remove {one ? 'them' : pub.length === preview.length ? 'them' : pub.map((p) => p.name).join(', ')} from the public Leadership page.</Warning>}
          <Buttons busy={busy} danger label={one ? 'Delete' : `Delete ${people(preview.length)}`} onGo={(el) => void go(el)} />
        </>
      )}
    </Modal>
  );
}

/**
 * Restoring with seats filled since: one card per seat, nothing chosen in advance; Restore stays off until
 * every seat has an answer. “Apply my choice to the other N” answers the rest the same way.
 */
export function SeatQuestions({ questions, onAnswer, onClose, intro }: {
  questions: SeatQuestion[]; onAnswer: (choices: Record<string, Choice>, el: HTMLElement) => void; onClose: () => void; intro?: string;
}) {
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const open = questions.filter((q) => !choices[q.memberId]).length;
  const first = (s: string) => s.split(/\s+/)[0] || s;
  const lastChoice = Object.values(choices).at(-1);
  return (
    <Modal title="Some seats were filled meanwhile" onClose={onClose} wide>
      {intro && <p className="text-body-md">{intro}</p>}
      <ul className="flex flex-col gap-3">
        {questions.map((q) => (
          <li key={q.memberId} className="flex flex-col gap-2 rounded-xl border border-outline-variant p-3">
            <p className="text-body-lg"><strong>{q.list}: {q.seat}</strong> is held now by {q.holder.name}. {q.name} held it before being deleted.</p>
            <fieldset className="flex flex-wrap gap-2">
              <legend className="sr-only">What to do with {q.seat}</legend>
              {(['keep', 'replace'] as const).map((c) => (
                <label key={c} className={cn('state-layer inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-label-lg font-semibold',
                  choices[q.memberId] === c ? 'border-primary bg-primary-container text-on-primary-container' : 'border-outline-variant')}>
                  <input type="radio" name={q.memberId} checked={choices[q.memberId] === c} onChange={() => setChoices((x) => ({ ...x, [q.memberId]: c }))} className="size-5 accent-primary" />
                  {c === 'keep' ? `Keep ${first(q.holder.name)}` : `Replace with ${first(q.name)}`}
                </label>
              ))}
            </fieldset>
          </li>
        ))}
      </ul>
      {lastChoice && open > 0 && (
        <button type="button" onClick={() => setChoices((x) => Object.fromEntries(questions.map((q) => [q.memberId, x[q.memberId] ?? lastChoice])))}
          className="state-layer self-start rounded-full px-3 py-2 text-label-lg font-semibold text-primary">
          Apply my choice ({lastChoice === 'keep' ? 'keep who holds it now' : 'replace'}) to the other {open} {open === 1 ? 'seat' : 'seats'}
        </button>
      )}
      <p className="text-body-md text-on-surface-variant">Keeping: the restored person comes back to their other lists, without this seat. Replacing: the person who holds it now comes off this seat only and stays in your contacts.</p>
      <Buttons busy={false} label={open ? `Choose for ${open} more ${open === 1 ? 'seat' : 'seats'}` : 'Restore'} disabled={open > 0} onGo={(el) => onAnswer(choices, el)} />
    </Modal>
  );
}

/** “Delete permanently now”: typed DELETE. */
export function PurgeDialog({ names, contactIds, onClose, say }: { names: string[]; contactIds: string[]; onClose: () => void; say: Say }) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  async function go(el: HTMLElement) {
    setBusy(true);
    const r = await deletePermanently(contactIds, typed).catch(() => ({ ok: false as const, error: OFFLINE }));
    setBusy(false);
    if (r.ok) closeModal(el);
    say(r);
  }
  const one = names.length === 1;
  return (
    <Modal title={one ? `Delete ${names[0]} permanently?` : `Delete ${people(names.length)} permanently?`} onClose={onClose} tone="danger">
      <p className="text-body-lg">
        This can’t be undone. Their photos are deleted, and their name, email and phone are replaced with “Deleted person” in the change history.
      </p>
      <label className="flex flex-col gap-1.5">
        <span className="text-label-lg font-semibold">Type DELETE to confirm</span>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false}
          className="w-full rounded-lg border border-outline bg-surface px-3 py-2.5 text-body-lg outline-none focus:border-2 focus:border-error focus:px-[11px]" />
      </label>
      <Buttons busy={busy} danger label="Delete permanently" disabled={typed !== 'DELETE'} onGo={(el) => void go(el)} />
    </Modal>
  );
}

/** Restore people; when seats were filled meanwhile, ask first (SeatQuestions), then restore with the answers. */
export function useRestore(say: Say, onDone?: () => void) {
  const [asking, setAsking] = useState<{ ids: string[]; questions: SeatQuestion[]; intro: string } | null>(null);
  async function run(ids: string[], choices: Record<string, Choice> = {}) {
    const r = await restore(ids, choices).catch(() => ({ ok: false as const, error: OFFLINE }));
    if (!r.ok && 'questions' in r && r.questions?.length) { setAsking({ ids, questions: r.questions, intro: r.error }); return; }
    setAsking(null);
    say(r);
    if (r.ok) onDone?.();
  }
  const dialog = asking && (
    <SeatQuestions questions={asking.questions} intro={asking.intro} onClose={() => setAsking(null)}
      onAnswer={(choices, el) => { closeModal(el); void run(asking.ids, choices); }} />
  );
  return { run, dialog };
}
