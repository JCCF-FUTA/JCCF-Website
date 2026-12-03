import { LoginForm } from './LoginForm';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <div className="mx-auto max-w-sm py-12">
      <h1 className="text-headline-sm font-semibold">Backoffice sign in</h1>
      <p className="mt-2 text-body-md text-on-surface-variant">Sign in with the JCCF FUTA Household or PRO Google account.</p>
      <LoginForm failed={Boolean(error)} />
    </div>
  );
}
