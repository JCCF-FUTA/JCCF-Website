import { lagosDate } from '@/lib/contacts/birthday';
import { peopleWithRoles, type PersonWithRoles } from '@/lib/contacts/data';
import { requireExecutive } from '../guard';
import { Notice, PageTitle } from '../ui';
import { BirthdaysView } from './BirthdaysView';

/** Birthdays: today, the next 30 days by date, and every month. Day and month only; no ages. */
export default async function BirthdaysPage() {
  const { sb } = await requireExecutive();
  let people: PersonWithRoles[] = [];
  let missing = 0;
  let problem = '';
  if (sb) {
    try {
      const [withB, without] = await Promise.all([peopleWithRoles(sb, 'with'), sb.from('contacts').select('id', { count: 'exact', head: true }).is('birthday_day', null).is('deleted_at', null)]);
      people = withB;
      missing = without.count ?? 0;
    } catch (e) {
      problem = (e as Error).message;
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageTitle title="Birthdays" intro="From the contact lists: day and month only, never a year. People born on 29 February are remembered on 28 February in other years." />
      {!sb && <Notice title="Supabase isn’t connected">Birthdays need Supabase and migration 0006 (SETUP.md §4).</Notice>}
      {problem && <Notice tone="warn" title="Birthdays couldn’t be loaded">{problem}. Run migration 0006 in Supabase (SETUP.md §4).</Notice>}
      {sb && !problem && <BirthdaysView people={people} missing={missing} today={lagosDate()} />}
    </div>
  );
}

