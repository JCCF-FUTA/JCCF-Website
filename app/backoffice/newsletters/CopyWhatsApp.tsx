'use client';

import { useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import type { Draft } from '@/lib/newsletter/content';
import { toWhatsApp } from '@/lib/newsletter/whatsapp';

/** Copies the message as WhatsApp text (*bold*, links on their own lines, no images). */
export function CopyWhatsApp({ draft, text }: { draft?: Draft; text?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  async function copy() {
    const value = text ?? (draft ? toWhatsApp(draft) : '');
    try {
      await navigator.clipboard.writeText(value);
      setState('copied');
    } catch {
      setState('failed');
    }
    setTimeout(() => setState('idle'), 3000);
  }
  return (
    <button type="button" onClick={copy}
      className="state-layer inline-flex h-10 items-center gap-1.5 rounded-full border border-outline-variant bg-surface px-4 text-label-lg font-semibold">
      <Icon name={state === 'copied' ? 'check' : 'content_copy'} size={20} />
      <span aria-live="polite">{state === 'copied' ? 'Copied for WhatsApp' : state === 'failed' ? 'Couldn’t copy: allow clipboard access' : 'Copy as WhatsApp text'}</span>
    </button>
  );
}
