'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import type { Say } from './Danger';

type Snack = { tone: 'ok' | 'error'; text: string; undo?: () => Promise<void> };

/** A message at the bottom of the screen; with Undo it stays 10 seconds, otherwise 6. */
export function useSnack(): { say: Say; snackbar: React.ReactNode } {
  const [snack, setSnack] = useState<Snack | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const say: Say = useCallback((r) => {
    const s: Snack = 'tone' in r ? r : r.ok ? { tone: 'ok', text: r.message } : { tone: 'error', text: r.error };
    setSnack(s);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSnack(null), s.undo ? 10000 : 6000);
  }, []);
  const snackbar = snack && (
    <div role={snack.tone === 'error' ? 'alert' : 'status'}
      className={cn('fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-lg items-center gap-3 rounded-xl px-4 py-3 text-body-md shadow-lg',
        snack.tone === 'error' ? 'bg-error-container text-on-error-container' : 'bg-inverse-surface text-inverse-on-surface')}>
      <Icon name={snack.tone === 'error' ? 'error' : 'check_circle'} size={20} className="shrink-0" />
      <span className="flex-1">{snack.text}</span>
      {snack.undo && (
        <button type="button" onClick={() => { const u = snack.undo!; setSnack(null); void u(); }}
          className="state-layer inline-flex h-10 items-center rounded-full px-3 font-semibold text-inverse-primary">Undo</button>
      )}
      <button type="button" onClick={() => setSnack(null)} aria-label="Dismiss" className="state-layer inline-flex size-10 items-center justify-center rounded-full"><Icon name="close" size={20} /></button>
    </div>
  );
  return { say, snackbar };
}
