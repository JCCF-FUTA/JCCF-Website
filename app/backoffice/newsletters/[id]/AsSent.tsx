'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';

/**
 * "View as sent": the frozen email exactly as recipients got it (html_snapshot), in a fully sandboxed
 * frame: no scripts can run in it (same-origin only so the frame can be sized to the email). Per-person links show sample values.
 */
export function AsSent({ html, text }: { html: string; text: string }) {
  const [view, setView] = useState<'email' | 'text'>('email');
  const [height, setHeight] = useState<number | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);

  // Fit the frame to the email. The srcDoc can finish loading before hydration, so measure now as well as on load.
  useEffect(() => {
    const f = frame.current;
    if (!f) return;
    const fit = () => { const b = f.contentDocument?.body; if (b) setHeight(b.scrollHeight + 32); };
    if (f.contentDocument?.readyState === 'complete') fit();
    f.addEventListener('load', fit);
    window.addEventListener('resize', fit);
    return () => { f.removeEventListener('load', fit); window.removeEventListener('resize', fit); };
  }, [view, html]);
  return (
    <section aria-label="As sent" className="flex flex-col gap-3 rounded-2xl border border-outline-variant bg-surface p-4 medium:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-title-md font-semibold">View as sent</h2>
        <div className="flex gap-1" role="group" aria-label="Show">
          {(['email', 'text'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
              className={cn('state-layer inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-label-lg font-semibold', view === v ? 'bg-primary-container text-on-primary-container' : 'text-on-surface')}>
              <Icon name={v === 'email' ? 'mail' : 'article'} size={20} /> {v === 'email' ? 'Email' : 'Plain text'}
            </button>
          ))}
        </div>
      </div>
      {view === 'email' ? (
        <iframe ref={frame} title="The email as sent" srcDoc={html} sandbox="allow-same-origin"
          style={height ? { height: Math.min(height, 4000) } : undefined}
          className="h-[80svh] w-full rounded-xl border-0 bg-[#f3eeed]" />
      ) : (
        <pre className="max-h-[80svh] overflow-auto whitespace-pre-wrap rounded-xl bg-surface-container-low p-4 font-sans text-body-md">{text}</pre>
      )}
      <p className="text-body-sm text-on-surface-variant">Each person’s unsubscribe link and “why you’re getting this” line were filled in for them; samples are shown here.</p>
    </section>
  );
}
