import Image from 'next/image';
import { LoginForm } from './LoginForm';

/** Sign in: one card on the warm grey ground (DESIGN-BACKOFFICE.md › Layout). */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <div className="flex flex-col items-center gap-6 rounded-bo-xl border border-bo-line bg-bo-surface p-6 text-center shadow-bo-card min-[30rem]:p-10">
      <Image src="/brand/jccf-logo-160.webp" alt="JCCF FUTA" width={64} height={64} className="size-16" priority />
      <div className="flex flex-col gap-2">
        <h1 className="text-bo-title-lg text-bo-ink text-balance">Sign in to the JCCF FUTA back office</h1>
        <p className="text-bo-body text-bo-ink-muted">Use the Household or PRO Google account.</p>
      </div>
      <LoginForm failed={Boolean(error)} />
      <a href="/" className="inline-flex min-h-11 items-center rounded-bo-pill px-3 text-bo-nav text-bo-ink-muted hover:text-bo-ink">Back to the website</a>
    </div>
  );
}
