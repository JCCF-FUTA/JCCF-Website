'use client';

import { useState } from 'react';
import { Button } from '@/components/backoffice/ui/Button';
import { ConfirmDialog } from '@/components/backoffice/ui/ConfirmDialog';
import { Drawer } from '@/components/backoffice/ui/Drawer';
import { Toast } from '@/components/backoffice/ui/Toast';

/** The pieces that open on demand: a confirm, a drawer and a toast. Nothing here saves anything. */
export function Demos() {
  const [confirm, setConfirm] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="danger" icon="delete" onClick={() => setConfirm(true)}>Delete (opens a confirm)</Button>
      <Button variant="secondary" icon="tune" onClick={() => setDrawer(true)}>Open a drawer</Button>
      <Button variant="secondary" icon="check" onClick={() => setToast(`Saved at ${new Date().toLocaleTimeString('en-GB')}.`)}>Show a toast</Button>
      <ConfirmDialog open={confirm} title="Delete “Freshers Summit 2026”?" confirmLabel="Delete" onConfirm={() => setConfirm(false)} onClose={() => setConfirm(false)}>
        It comes off the website. You can restore it from Recently deleted for 30 days.
      </ConfirmDialog>
      <Drawer open={drawer} onClose={() => setDrawer(false)} title="Filters" side="right">
        <p className="text-bo-body text-bo-ink-muted">A drawer holds filters, the phone More sheet and phone search. Esc closes it.</p>
      </Drawer>
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}
