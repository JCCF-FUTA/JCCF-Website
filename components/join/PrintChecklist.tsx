'use client';

import { useEffect } from 'react';
import { Icon } from '@/components/ui/Icon';

/**
 * Printing the registration guide: every question opens for the printout (and closes again after), and
 * a "Print this guide" button. The rest of the print styling is CSS (app/globals.css, @media print).
 */
export function PrintChecklist() {
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    const before = () => {
      opened = Array.from(document.querySelectorAll<HTMLDetailsElement>('main details:not([open])'));
      opened.forEach((d) => { d.open = true; });
    };
    const afterPrint = () => { opened.forEach((d) => { d.open = false; }); opened = []; };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', afterPrint);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', afterPrint); };
  }, []);

  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="state-layer inline-flex h-12 items-center gap-2 rounded-full px-4 text-label-lg font-semibold text-primary print:hidden"
    >
      <Icon name="print" size={20} /> Print this guide
    </button>
  );
}
