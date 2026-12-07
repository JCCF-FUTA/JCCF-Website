import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Icon } from '@/components/ui/Icon';
import { getContactNames, getList, getMembers, positionSuggestions } from '@/lib/contacts/data';
import { ALUMNI } from '@/lib/contacts/fields';
import { requireExecutive } from '../../guard';
import { Notice } from '../../ui';
import { AddPerson } from './AddPerson';
import { ListTable } from './ListTable';

/** One contact list: everyone on it (current and past), add people, bulk changes, export. */
export default async function ContactListPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { sb } = await requireExecutive();
  if (!sb) notFound();
  const list = await getList(sb, slug).catch(() => null);
  if (!list) notFound();
  const [members, contacts] = await Promise.all([getMembers(sb, list.id), getContactNames(sb)]);
  const current = new Set(members.filter((m) => m.is_current).map((m) => m.contact_id)).size;
  const total = new Set(members.map((m) => m.contact_id)).size;
  const isAlumni = list.slug === ALUMNI;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/backoffice/contacts" className="inline-flex h-10 items-center gap-1 self-start text-label-lg font-semibold text-primary">
          <Icon name="arrow_back" size={20} /> Contact lists
        </Link>
        <h1 className="text-headline-sm font-semibold">{list.name}</h1>
        <p className="text-body-md text-on-surface-variant">
          {current} current · {total} in total{list.description ? ` · ${list.description}` : ''}
        </p>
      </div>
      {isAlumni && <Notice>Grouped by position, newest session first. To bring people here from another list, tick them there and choose “Copy to Alumni”.</Notice>}

      <AddPerson listId={list.id} listName={list.name} suggestions={positionSuggestions(list, members)} contacts={contacts} />

      <ListTable listId={list.id} slug={list.slug} listName={list.name} members={members} grouped={isAlumni} canCopyToAlumni={!isAlumni} />
    </div>
  );
}
