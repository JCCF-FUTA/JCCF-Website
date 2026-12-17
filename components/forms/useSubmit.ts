'use client';

import { useState } from 'react';
import { turnstileEnabled } from './Turnstile';

export type SubmitState = 'idle' | 'submitting' | 'success' | 'error';

/** POST JSON to an API route with friendly error messages (DESIGN §C26: never raw error text). */
export function useSubmit<T extends Record<string, unknown>>(url: string) {
  const [state, setState] = useState<SubmitState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [resetKey, setResetKey] = useState(0);

  async function submit(body: T) {
    // Forms with a spam check send `token`. Until Cloudflare has given one, don't send a request the
    // server will refuse; say what's happening instead.
    if (turnstileEnabled && 'token' in body && !body.token) {
      setError('One moment: the spam check is still running. Try again in a few seconds.');
      setState('error');
      return null;
    }
    setState('submitting');
    setError(null);
    setFieldErrors({});
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; fields?: Record<string, string> };
      if (!res.ok || !data.ok) {
        setFieldErrors(data.fields ?? {});
        setError(data.error ?? 'We couldn’t send that. Please try again.');
        setState('error');
        setResetKey((k) => k + 1);
        return null;
      }
      setState('success');
      // Turnstile tokens are single-use: a second submission from this page needs a fresh one.
      setResetKey((k) => k + 1);
      return data;
    } catch {
      setError('We couldn’t reach the server. Check your connection and try again.');
      setState('error');
      setResetKey((k) => k + 1);
      return null;
    }
  }

  return { state, error, fieldErrors, submit, resetKey, reset: () => setState('idle') };
}
