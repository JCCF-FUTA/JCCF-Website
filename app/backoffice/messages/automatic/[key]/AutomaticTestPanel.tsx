'use client';

import { useState } from 'react';
import type { Draft } from '@/lib/newsletter/content';
import type { SendState } from '@/app/backoffice/newsletters/editor/CampaignEditor';
import { sendAutomaticTemplateTest } from '@/app/backoffice/settings/emails/actions';

export function AutomaticTestPanel({ templateKey, state, enabled }: { templateKey: string; state: SendState; enabled: boolean }) {
  const [status, setStatus] = useState<{ busy: boolean; message?: string; error?: boolean }>({ busy: false });
  async function sendTest() {
    setStatus({ busy: true });
    if (state.dirty) {
      const saved = await state.save();
      if (!saved) { setStatus({ busy: false, message: 'Could not save the draft before sending the test.', error: true }); return; }
    }
    const result = await sendAutomaticTemplateTest(templateKey, JSON.parse(JSON.stringify(state.draft)) as Draft);
    setStatus(result.ok ? { busy: false, message: 'Test sent to the two admin addresses only.' } : { busy: false, message: result.error, error: true });
  }
  return <section className="flex flex-col gap-3 rounded-bo-xl border border-bo-line bg-bo-surface p-5 medium:p-6">
    <h2 className="text-bo-title font-semibold">Send a test</h2>
    <p className="text-bo-body text-bo-ink-muted">Sends this draft with [TEST] in the subject to the first two admin addresses only. It does not use the automatic email’s real recipient list.</p>
    <button type="button" onClick={sendTest} disabled={!enabled || status.busy} className="state-layer inline-flex min-h-11 self-start items-center rounded-bo-pill border border-bo-line px-4 text-bo-nav font-semibold disabled:opacity-50">{status.busy ? 'Sending test…' : 'Send test to me'}</button>
    {status.message && <p role={status.error ? 'alert' : 'status'} className={status.error ? 'text-bo-body text-bo-danger' : 'text-bo-body text-bo-success'}>{status.message}</p>}
  </section>;
}
