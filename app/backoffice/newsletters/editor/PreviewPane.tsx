'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import type { Draft } from '@/lib/newsletter/content';
import { previewDraft } from '../preview-action';

/** Server actions only accept plain data: strip anything the editor's objects carry beyond JSON. */
export const plain = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

const WIDTHS = { desktop: 600, phone: 375 } as const;
type Width = keyof typeof WIDTHS;

/**
 * Live preview: re-rendered on the server shortly after each change, shown in a sandboxed frame
 * (no scripts) at email width (600px) or phone width (375px), scaled down to fit the column.
 */
export function PreviewPane({ draft }: { draft: Draft }) {
  const [width, setWidth] = useState<Width>('desktop');
  const [view, setView] = useState<'email' | 'text'>('email');
  const [out, setOut] = useState<{ html: string; text: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [height, setHeight] = useState(900);
  const [boxWidth, setBoxWidth] = useState(600);
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const seq = useRef(0);

  // Re-render 600ms after the last change; ignore answers to older requests.
  useEffect(() => {
    const n = ++seq.current;
    const t = setTimeout(async () => {
      setBusy(true);
      const res = await previewDraft(plain(draft));
      if (n !== seq.current) return;
      setBusy(false);
      if (res.ok) { setOut({ html: res.html, text: res.text }); setError(''); } else setError(res.error);
    }, 600);
    return () => clearTimeout(t);
  }, [draft]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBoxWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const w = WIDTHS[width];
  const scale = Math.min(1, boxWidth / w);
  const fit = () => {
    const doc = frame.current?.contentDocument;
    if (doc) setHeight(Math.max(400, doc.documentElement.scrollHeight));
  };

  return (
    <section aria-label="Preview" className="flex flex-col gap-3 rounded-bo-xl border border-bo-line bg-bo-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-bo-title font-semibold">
          Preview {busy && <Icon name="progress_activity" size={20} className="animate-spin text-bo-ink-muted" label="Updating" />}
        </h2>
        <div className="flex gap-1" role="group" aria-label="Preview options">
          <Seg on={view === 'email' && width === 'desktop'} onClick={() => { setView('email'); setWidth('desktop'); }} icon="desktop_windows">Desktop</Seg>
          <Seg on={view === 'email' && width === 'phone'} onClick={() => { setView('email'); setWidth('phone'); }} icon="mobile">Phone</Seg>
          <Seg on={view === 'text'} onClick={() => setView('text')} icon="article">Text</Seg>
        </div>
      </div>
      {error && <p role="alert" className="text-bo-body text-bo-danger">{error}</p>}
      <div ref={box} data-bo="" data-theme="light" className="overflow-hidden rounded-bo-md bg-bo-surface-muted">
        {view === 'text' ? (
          <pre className="max-h-[80svh] overflow-auto whitespace-pre-wrap p-4 font-sans text-bo-body text-bo-ink">{out?.text ?? ''}</pre>
        ) : (
          <div style={{ height: height * scale }} className="relative">
            <iframe
              ref={frame}
              title="Email preview"
              srcDoc={out?.html ?? ''}
              sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
              onLoad={fit}
              style={{ width: w, height, transform: `scale(${scale})`, transformOrigin: 'top left', left: Math.max(0, (boxWidth - w * scale) / 2) }}
              className="absolute top-0 border-0 bg-bo-surface-muted"
            />
          </div>
        )}
      </div>
      <p className="text-bo-small text-bo-ink-muted">Inboxes differ a little. Send a test to see it in Gmail on a phone.</p>
    </section>
  );
}

function Seg({ on, onClick, icon, children }: { on: boolean; onClick: () => void; icon: string; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cn('state-layer inline-flex h-11 items-center gap-1.5 rounded-bo-pill px-3 text-bo-nav font-semibold', on ? 'bg-bo-ink text-bo-on-ink' : 'text-bo-ink')}>
      <Icon name={icon} size={20} /> {children}
    </button>
  );
}
