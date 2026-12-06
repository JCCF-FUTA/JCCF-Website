'use client';

import { useRef } from 'react';
import { cn } from '@/lib/cn';
import { Button, type Tone } from '@/components/ui/Button';
import { showSnackbar } from '@/components/ui/Snackbar';

/**
 * The account number in large tabular figures with a Copy button. Copies with the Clipboard API; where
 * that's blocked (old browsers, http, permissions), it selects the number so the visitor can copy it.
 */
export function AccountNumber({ number, tone = 'light', className }: { number: string; tone?: Tone; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(number);
      showSnackbar('Account number copied');
    } catch {
      const el = ref.current;
      const sel = window.getSelection();
      if (!el || !sel) return;
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
      showSnackbar('Account number selected. Copy it from your device’s menu.');
    }
  };

  return (
    <div className={cn('flex flex-wrap items-center gap-x-5 gap-y-3', className)}>
      <span ref={ref} className="font-display text-display-sm leading-none tracking-wide tabular-nums select-all">{number}</span>
      <Button variant="tonal" tone={tone} icon="content_copy" onClick={copy}>
        Copy<span className="sr-only"> account number</span>
      </Button>
    </div>
  );
}
