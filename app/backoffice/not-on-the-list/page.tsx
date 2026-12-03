import { redirect } from 'next/navigation';
import { getStaff } from '@/lib/supabase/server';
import { Icon } from '@/components/ui/Icon';
import { signOut } from '../actions';

/** Signed in with Google, but that account isn't in public.executives. */
export default async function NotOnTheListPage() {
  const staff = await getStaff();
  if (!staff) redirect('/backoffice/login');
  if (staff.executive) redirect('/backoffice');
  return (
    <div className="mx-auto flex max-w-md flex-col gap-4 py-12">
      <h1 className="text-headline-sm font-semibold">This account isn’t on the list</h1>
      <p className="text-body-lg text-on-surface-variant">
        You’re signed in as <strong className="text-on-surface">{staff.user.email}</strong>. Only the JCCF FUTA Household and PRO Google accounts can open the backoffice.
      </p>
      <p className="text-body-md text-on-surface-variant">If you look after the website for the Household, sign out and sign in with one of those accounts.</p>
      <form action={signOut}>
        <button className="state-layer inline-flex h-12 items-center gap-2 rounded-full border border-outline-variant bg-surface px-5 text-label-lg font-semibold"><Icon name="logout" size={20} /> Sign out</button>
      </form>
    </div>
  );
}
