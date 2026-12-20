import { redirect } from 'next/navigation';
import { getStaff } from '@/lib/supabase/server';
import { Button } from '@/components/backoffice/ui/Button';
import { signOut } from '../actions';

/** Signed in with Google, but that account isn't in public.executives. */
export default async function NotOnTheListPage() {
  const staff = await getStaff();
  if (!staff) redirect('/backoffice/login');
  if (staff.executive) redirect('/backoffice');
  return (
    <div className="flex flex-col gap-4 rounded-bo-xl border border-bo-line bg-bo-surface p-6 shadow-bo-card min-[30rem]:p-10">
      <h1 className="text-bo-title-lg text-bo-ink">This account isn’t on the list</h1>
      <p className="text-bo-body text-bo-ink-muted">
        You’re signed in as <strong className="text-bo-ink">{staff.user.email}</strong>. Only the JCCF FUTA Household and PRO Google accounts can open the back office.
      </p>
      <p className="text-bo-body text-bo-ink-muted">If you look after the website for the Household, sign out and sign in with one of those accounts.</p>
      <form action={signOut}>
        <Button variant="secondary" icon="logout">Sign out</Button>
      </form>
    </div>
  );
}
