import { notFound } from 'next/navigation';
import { getContactNames } from '@/lib/contacts/data';
import { currentSession, listBySlug, loadContext, loadMembers, type ListContext } from '@/lib/lists/data';
import { fellowshipRefs } from '@/lib/lists/fellowships';
import { ruleFor } from '@/lib/lists/rules';
import { requireExecutive } from '../../guard';
import { Notice } from '../../ui';
import { ListScreen } from './ListScreen';
import { screenOptions } from './options';

/** What each list is for, in a line under its name. */
const ABOUT: Record<string, string> = {
  'committee-of-presidents': 'One President per fellowship per session.',
  'committee-of-general-secretaries': 'One General Secretary per fellowship per session.',
  'household-executives': 'One person per office per session. The current generation is shown on the public Leadership page, with photos.',
  'jccf-unit-assistants': 'One assistant per unit per session. The current assistants are named on the public Leadership page (no photos).',
  alumni: 'Grouped by the position they held, newest session first. To bring people here from another list, tick them there and choose “Copy to Alumni”.',
  'school-officials': 'One current holder per position. Past holders are kept below.',
  'fathers-of-the-land': 'Title and name. No seats.',
};

/** One contact list: its views, add, select, export. */
export default async function ContactListPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ view?: string }> }) {
  const { slug } = await params;
  const { view = '' } = await searchParams;
  const { sb } = await requireExecutive();
  const rule = ruleFor(slug);
  if (!sb || !rule) notFound();

  let ctx: ListContext;
  try {
    ctx = await loadContext(sb, await fellowshipRefs());
  } catch (e) {
    return <Notice tone="warn" title="This list couldn’t be loaded">{(e as Error).message}. Run migration 0009 in Supabase (SETUP.md §4).</Notice>;
  }
  const list = listBySlug(ctx, slug);
  if (!list) notFound();
  const [members, contacts] = await Promise.all([loadMembers(sb, ctx, list.id), getContactNames(sb)]);
  const now = currentSession(ctx);

  const o = screenOptions(ctx, list, rule, members, contacts);
  const current = new Set(members.filter((m) => m.isCurrent).map((m) => m.contactId)).size;
  const total = new Set(members.map((m) => m.contactId)).size;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-headline-sm font-semibold">{list.name}</h1>
        <p className="text-body-md text-on-surface-variant">
          {current} current · {total} in total{rule.usesSession && now ? ` · Current session ${now.label}` : ''}
        </p>
        {ABOUT[slug] && <p className="max-w-[70ch] text-body-md text-on-surface-variant">{ABOUT[slug]}</p>}
      </div>
      {rule.photos && !o.photos && <Notice>Photos can be added once Cloudinary is set up (SETUP.md, Cloudinary).</Notice>}
      <ListScreen o={o} members={members} view={view} />
    </div>
  );
}
