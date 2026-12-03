'use client';

import { useActionState } from 'react';
import { Brand } from '@/components/ui/Brand';
import { FormAlert } from '@/components/forms/Fields';
import { Icon } from '@/components/ui/Icon';
import { signInWithGoogle } from '../actions';

export function LoginForm({ failed }: { failed?: boolean }) {
  const [state, action, pending] = useActionState(signInWithGoogle, undefined);
  const error = state?.error ?? (failed ? 'Google sign-in didn’t finish. Try again.' : undefined);
  return (
    <form action={action} className="mt-6 flex flex-col gap-4">
      {error && <FormAlert>{error}</FormAlert>}
      <button
        type="submit"
        disabled={pending}
        className="state-layer inline-flex h-12 w-full items-center justify-center gap-3 rounded-full border border-outline bg-surface px-6 text-label-lg font-semibold text-on-surface disabled:opacity-60"
      >
        {pending ? <Icon name="progress_activity" size={20} className="animate-spin" /> : <Brand name="google" size={20} />}
        Sign in with Google
      </button>
    </form>
  );
}
