'use client';

import Link from 'next/link';
import { createContext, useContext } from 'react';
import { cn } from '@/lib/cn';
import { initials } from '@/lib/leadership/offices';
import type { Member } from '@/lib/lists/data';
import type { EntryInput } from '@/lib/lists/members';
import type { ListRule } from '@/lib/lists/rules';
import type { ActionResult } from '../list-actions';

/** What a list screen needs besides its people: plain data from the server page. */
export type Opt = { id: string; label: string };
export type SessionOpt = { id: string; label: string; generation: number; name: string | null; theme: string | null; isCurrent: boolean };
export type ScreenOptions = {
  slug: string;
  listId: string;
  listName: string;
  rule: ListRule;
  /** Newest first. */
  sessions: SessionOpt[];
  currentSessionId: string | null;
  /** Short name first (“RCF”), full name second. */
  fellowships: { id: string; short: string; name: string }[];
  offices: Opt[];
  units: Opt[];
  /** Everyone in contacts, for “Someone already in contacts”. */
  contacts: { id: string; full_name: string; fellowship: string | null }[];
  positions: string[];
  /** Cloudinary is set up, so photos can be added. */
  photos: boolean;
};

export type Snack = { tone: 'ok' | 'error'; text: string; undo?: () => Promise<void> };

export type ScreenUI = {
  o: ScreenOptions;
  members: Member[];
  selected: Set<string>;
  toggle: (id: string) => void;
  /** Tick or untick several entries at once. */
  select: (ids: string[], on: boolean) => void;
  /** Open “Add person”, with any seat already chosen (an empty seat’s “Add”). */
  add: (prefill?: EntryInput) => void;
  /** Open “Change” for one entry. */
  edit: (m: Member) => void;
  say: (r: ActionResult | Snack) => void;
};

export const UI = createContext<ScreenUI | null>(null);
export function useUI() {
  const ui = useContext(UI);
  if (!ui) throw new Error('useUI outside a list screen');
  return ui;
}

export const personHref = (m: Member, slug: string) => `/backoffice/contacts/person/${m.contactId}?from=${slug}`;

/** “Tolu Ade (President, RCF, 2026/2027)”: how an entry is named in questions and messages. */
export function entryLabel(m: Member, slug: string) {
  const where = slug === 'household-executives' ? m.office : slug === 'jccf-unit-assistants' ? (m.unit ? `${m.unit} unit` : null) : m.position;
  const parts = [where, slug.startsWith('committee') ? m.fellowship : null, m.session].filter(Boolean);
  return `${m.title ? `${m.title} ` : ''}${m.name}${parts.length ? ` (${parts.join(', ')})` : ''}`;
}

export const displayName = (m: Member) => `${m.title ? `${m.title} ` : ''}${m.name}`;

/** A square Cloudinary crop around the face (the original stays as uploaded). */
export const squarePhoto = (url: string, px: number) =>
  url.replace('/image/upload/', `/image/upload/c_fill,g_auto,w_${px},h_${px},f_auto,q_auto/`);

export function Avatar({ m, size = 56, className }: { m: Pick<Member, 'name' | 'photoUrl'>; size?: number; className?: string }) {
  if (m.photoUrl) {
    // eslint-disable-next-line @next/next/no-img-element -- Cloudinary already resizes; no second optimiser
    return <img src={squarePhoto(m.photoUrl, size * 2)} alt="" width={size} height={size} loading="lazy" className={cn('shrink-0 rounded-xl bg-surface-container-high object-cover', className)} style={{ width: size, height: size }} />;
  }
  return (
    <span aria-hidden="true" className={cn('flex shrink-0 items-center justify-center rounded-xl bg-primary-container font-semibold text-on-primary-container', className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}>
      {initials(m.name)}
    </span>
  );
}

/** The selection checkbox on a card, timeline or table row. */
export function Tick({ m, className }: { m: Member; className?: string }) {
  const { selected, toggle, o } = useUI();
  return (
    <input type="checkbox" checked={selected.has(m.id)} onChange={() => toggle(m.id)}
      aria-label={`Select ${entryLabel(m, o.slug)}`} className={cn('size-5 shrink-0 accent-primary', className)} />
  );
}

/** A person’s name, linked to their page. */
export function PersonLink({ m, className }: { m: Member; className?: string }) {
  const { o } = useUI();
  return <Link href={personHref(m, o.slug)} className={cn('font-semibold text-primary', className)}>{displayName(m)}</Link>;
}

/** The small “Change” button on an entry. */
export function ChangeButton({ m }: { m: Member }) {
  const { edit } = useUI();
  return (
    <button type="button" onClick={() => edit(m)}
      className="state-layer inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-3 text-label-lg font-semibold text-primary">
      Change<span className="sr-only"> {m.name}</span>
    </button>
  );
}

/** “Empty — Add”: a seat nobody holds, with the seat already chosen in the form. */
export function EmptySeat({ label, prefill, className }: { label?: string; prefill: EntryInput; className?: string }) {
  const { add } = useUI();
  return (
    <span className={cn('flex flex-wrap items-center gap-x-2 text-body-md text-on-surface-variant', className)}>
      Empty
      <span aria-hidden="true">—</span>
      <button type="button" onClick={() => add(prefill)} className="state-layer -mx-2 inline-flex min-h-10 items-center rounded-full px-2 font-semibold text-primary">
        Add{label && <span className="sr-only"> {label}</span>}
      </button>
    </span>
  );
}

export const dash = <span className="text-on-surface-variant">–</span>;

export function sessionHeading(s: SessionOpt) {
  return `${ordinalWord(s.generation)} Generation${s.name ? ` · ${s.name}` : ''}`;
}
export function ordinalWord(n: number) {
  const v = n % 100;
  return `${n}${v >= 11 && v <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}
