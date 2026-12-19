import { redirect } from 'next/navigation';
import { integrations } from '@/lib/integrations';
import { normaliseDraft, TEMPLATES } from '@/lib/newsletter/content';
import { contactListOptions } from '@/lib/contacts/audience';
import { LIST_KINDS } from '@/lib/newsletter/lists';
import { cardOptions } from '@/lib/newsletter/cards';
import { requireExecutive } from '../../guard';
import { Budget } from '../Budget';
import { subscriberCounts } from '../data';
import { EditorScreen } from '../editor/EditorScreen';
import { withoutDeleted } from '@/lib/soft-delete';

/**
 * New message: the editor with nothing saved yet. The template (newsletter, letter, announcement) is
 * picked inside. The first autosave, once a subject or message is typed, or "Save draft" creates the
 * draft; leaving before that creates nothing. ?list=<id> addresses it to one email list (a letter).
 */
export default async function NewMessagePage({ searchParams }: { searchParams: Promise<{ list?: string; template?: string; programme?: string }> }) {
  const { sb, preview } = await requireExecutive();
  if (preview || !sb) redirect('/backoffice/newsletters/preview');
  const sp = await searchParams;
  const list = sp.list && /^[0-9a-f-]{36}$/i.test(sp.list) ? sp.list : null;
  const template = sp.template && sp.template in TEMPLATES ? sp.template : list ? 'letter' : undefined;
  const initial = normaliseDraft({ template, audience: list ? { subscribers: false, presidents: false, contactLists: [], lists: [list], emails: [] } : undefined });
  // "Announce it" (Home → Next programme): the announcement filled from that programme, as "Fill from a programme" does.
  if (initial.template === 'announcement' && sp.programme) {
    const p = (await cardOptions().catch(() => null))?.programmes.find((x) => x.slug === sp.programme);
    if (p) {
      const f = p.fill;
      initial.subject = p.title;
      initial.preheader = p.line;
      initial.content.announcement = { ...initial.content.announcement!, weekday: f.weekday, date: f.date, title: f.title, time: f.time, venue: f.venue, buttonLabel: f.buttonLabel, buttonUrl: f.buttonUrl };
    }
  }
  const [{ total }, contactLists, aud] = await Promise.all([
    subscriberCounts(sb),
    contactListOptions(sb),
    withoutDeleted((alive) => { const q = sb.from('audiences').select('id, name, audience_members(count)').in('kind', [...LIST_KINDS]); return (alive ? q.is('deleted_at', null) : q).order('created_at', { ascending: false }); }),
  ]);
  const lists = ((aud.data ?? []) as { id: string; name: string; audience_members: { count: number }[] }[])
    .map((l) => ({ id: l.id, name: l.name, count: l.audience_members[0]?.count ?? 0 }));
  return (
    <EditorScreen
      id={null}
      canSave
      initial={initial}
      initialTested={false}
      canUpload={integrations.cloudinaryUpload}
      canSend={integrations.brevo}
      lists={lists}
      contactLists={contactLists}
      subscribers={total}
      budget={<Budget sb={sb} />}
    />
  );
}
