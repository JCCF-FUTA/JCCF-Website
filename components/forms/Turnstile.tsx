'use client';

import Script from 'next/script';
import { useEffect, useRef } from 'react';
import { cn } from '@/lib/cn';
import { TURNSTILE_SITE_KEY, type TurnstileAction } from '@/lib/turnstile-config';

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      reset: (id?: string) => void;
      remove: (id?: string) => void;
    };
  }
}

const SITE_KEY = TURNSTILE_SITE_KEY;

/**
 * Cloudflare Turnstile (invisible/managed). Renders nothing when no site key is configured (local development).
 * Loaded only on pages with a form (DESIGN §14: no third-party script on first paint elsewhere).
 * `action` names the form; the server checks Cloudflare reports the same one (lib/turnstile.ts).
 * Tokens are single-use: the form bumps `resetKey` after each submission to get a fresh one.
 * Size "flexible": it stretches to the form's width, down to Cloudflare's 300px minimum.
 */
export function Turnstile({ action, onToken, resetKey, className }: { action: TurnstileAction; onToken: (token: string | null) => void; resetKey?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useRef<string | undefined>(undefined);

  const render = () => {
    if (!SITE_KEY || !ref.current || !window.turnstile || id.current) return;
    id.current = window.turnstile.render(ref.current, {
      sitekey: SITE_KEY,
      action,
      size: 'flexible',
      appearance: 'interaction-only',
      callback: (t: string) => onToken(t),
      'expired-callback': () => onToken(null),
      'error-callback': () => onToken(null),
    });
  };

  useEffect(() => {
    render();
    return () => {
      if (id.current) window.turnstile?.remove(id.current);
      id.current = undefined;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!resetKey || !id.current) return;
    onToken(null); // the old token is spent; wait for the new one
    window.turnstile?.reset(id.current);
  }, [resetKey]);

  if (!SITE_KEY) return null;
  return (
    <>
      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" strategy="lazyOnload" onLoad={render} />
      {/* Flexible size: fills the form's width (Cloudflare's minimum is 300px). 16px from the button whenever it shows. */}
      <div ref={ref} className={cn('min-h-0 w-full max-w-full empty:hidden [&:not(:empty)]:my-4', className)} />
    </>
  );
}

export const turnstileEnabled = Boolean(SITE_KEY);
