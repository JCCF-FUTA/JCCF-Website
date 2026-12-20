'use client';

import { useActionState } from 'react';
import { Brand } from '@/components/ui/Brand';
import { Button } from '@/components/backoffice/ui/Button';
import { Notice } from '@/components/backoffice/ui/Notice';
import { signInWithGoogle } from '../actions';

export function LoginForm({ failed }: { failed?: boolean }) {
  const [state, action, pending] = useActionState(signInWithGoogle, undefined);
  const error = state?.error ?? (failed ? 'Google sign-in didn’t finish. Try again.' : undefined);
  return (
    <form action={action} className="flex w-full flex-col gap-4 text-left">
      {error && <Notice tone="error">{error}</Notice>}
      <Button size="lg" pending={pending} className="w-full">
        {!pending && (
          // The Google mark keeps its own colours, so it sits on a small light disc in both themes.
          <span data-bo="" data-theme="light" className="flex size-7 items-center justify-center rounded-bo-pill bg-bo-surface" aria-hidden>
            <Brand name="google" size={20} />
          </span>
        )}
        Sign in with Google
      </Button>
    </form>
  );
}
