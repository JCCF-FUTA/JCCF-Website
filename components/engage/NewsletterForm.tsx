'use client';

import { useState } from 'react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Turnstile } from '@/components/forms/Turnstile';
import { useSubmit } from '@/components/forms/useSubmit';

/**
 * Email sign-up (PRD F7): first name, email, Subscribe. The first name is required so every email can greet
 * them by it ("Dear Tolu"); the server tidies it (lib/newsletter/greeting.ts tidyFirstName).
 * `compact` keeps the fields and button on one line from medium widths. `stacked`: one above the other at
 * every width (narrow side panels). `deep` is the site-wide band: light text on the deep red card.
 */
export function NewsletterForm({ source, compact, stacked, tone = 'light' }: { source: string; compact?: boolean; stacked?: boolean; tone?: 'light' | 'stage' | 'deep' }) {
  const dark = tone !== 'light';
  const [firstName, setFirstName] = useState('');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const { state, error, fieldErrors, submit, resetKey } = useSubmit('/api/newsletter');

  const labelTone = tone === 'light' ? 'text-on-surface-variant' : tone === 'stage' ? 'text-on-stage-variant' : 'text-white/85';
  const field = cn(
    'h-14 min-w-0 rounded-full border px-5 text-body-lg outline-none transition-colors focus:border-2',
    tone === 'stage' && 'border-stage-outline bg-white/5 text-on-stage placeholder:text-on-stage-variant focus:border-glow',
    tone === 'deep' && 'border-white/15 bg-white/10 text-white placeholder:text-white/75 focus:border-white',
    tone === 'light' && 'border-outline bg-surface-container-lowest text-on-surface placeholder:text-on-surface-variant focus:border-primary',
  );

  if (state === 'success') {
    return (
      <p role="status" className="flex items-center gap-2 text-title-md font-semibold">
        <Icon name="check_circle" filled className={dark ? 'text-glow' : 'text-primary'} />
        You’re in. Watch your inbox for programme dates and devotionals.
      </p>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit({ first_name: firstName, email, source, token });
      }}
      className="w-full"
      noValidate
    >
      <div className={cn('flex gap-2', stacked ? 'flex-col' : 'flex-col medium:flex-row medium:items-end')}>
        <div className={cn('flex flex-col gap-1', !stacked && 'medium:w-44 medium:shrink-0')}>
          <label htmlFor={`nl-${source}-name`} className={cn('px-5 text-label-md font-semibold', labelTone)}>First name</label>
          <input
            id={`nl-${source}-name`}
            type="text"
            required
            maxLength={40}
            autoComplete="given-name"
            autoCapitalize="words"
            placeholder="e.g. Tolu"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            aria-invalid={!!fieldErrors.first_name || undefined}
            aria-describedby={error ? `nl-${source}-err` : undefined}
            className={cn(field, 'w-full')}
          />
        </div>
        <div className={cn('flex min-w-0 flex-col gap-1', !stacked && 'medium:flex-1')}>
          <label htmlFor={`nl-${source}`} className={cn('px-5 text-label-md font-semibold', labelTone)}>Email address</label>
          <input
            id={`nl-${source}`}
            type="email"
            required
            autoComplete="email"
            inputMode="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={!!fieldErrors.email || (state === 'error' && !fieldErrors.first_name) || undefined}
            aria-describedby={error ? `nl-${source}-err` : undefined}
            className={cn(field, 'w-full')}
          />
        </div>
        {tone === 'deep' ? (
          <button
            type="submit"
            aria-busy={state === 'submitting' || undefined}
            disabled={state === 'submitting'}
            className="state-layer inline-flex h-14 shrink-0 items-center justify-center gap-2 rounded-full bg-primary-container px-7 text-label-lg font-semibold text-on-primary-container transition-transform active:scale-[0.98] disabled:opacity-70"
          >
            {state === 'submitting' && <Icon name="progress_activity" size={20} className="animate-spin" />}
            Subscribe
          </button>
        ) : (
          <Button type="submit" size="lg" tone={tone} loading={state === 'submitting'} className={compact ? 'px-6' : ''} icon={compact ? undefined : 'mail'}>
            Subscribe
          </Button>
        )}
      </div>
      <Turnstile action="newsletter" onToken={setToken} resetKey={resetKey} />
      {error && (
        <p id={`nl-${source}-err`} role="alert" className={cn('mt-2 px-5 text-body-sm', tone === 'stage' && 'text-stage-accent-text', tone === 'deep' && 'font-semibold text-primary-container', tone === 'light' && 'text-error')}>
          {error}
        </p>
      )}
    </form>
  );
}
