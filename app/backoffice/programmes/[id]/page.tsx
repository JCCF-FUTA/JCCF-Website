import Link from 'next/link';
import { notFound } from 'next/navigation';
import { dayPlan, isUnlocked, slotLabel, unlocksOn } from '@/lib/programmes/programme-types';
import { getProgrammeTypes } from '@/lib/programmes/types-data';
import { ConfirmButton } from '../../ConfirmButton';
import { requireExecutive } from '../../guard';
import { AdminButton, Notice, PageTitle, Panel, StatusPill } from '../../ui';
import { setProgrammeHidden } from '../actions';
import { dayOf, getProgramme, sermonFor, typeOf } from '../data';
import { Photos } from '../Photos';
import { ProgrammeForm } from '../ProgrammeForm';
import { MinistersForm, SlotSermonForm, type SlotView } from '../Slots';
import { ProgrammesTabs } from '../Tabs';

const SAVED: Record<string, string> = { new: 'Programme created. Plan the ministers below.', programme: 'Saved.', hidden: 'Hidden from the website and every email.', shown: 'Back on the website.' };
const timeOf = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));

/** One programme: edit the group, plan ministers, add sermons after each day, and upload photos. */
export default async function ProgrammePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  await requireExecutive();
  const [{ id }, sp, types] = await Promise.all([params, searchParams, getProgrammeTypes()]);
  const p = await getProgramme(decodeURIComponent(id));
  if (!p) notFound();
  const t = typeOf(p, types);
  const start = dayOf(p.start);
  const end = dayOf(p.end ?? p.start);
  const today = dayOf(new Date().toISOString());
  const slots: SlotView[] = t ? p.slots.map((s, i) => {
    const sermon = sermonFor(p, s) ?? null;
    return { key: s._key, label: slotLabel(t, s, i), date: s.date ?? null, ministerName: s.ministerName ?? '', ministerTitle: s.ministerTitle ?? '', unlocked: isUnlocked(t, s, end, today), unlocksOn: unlocksOn(t, s, end), sermon };
  }) : [];
  const days = t ? dayPlan(t, start) : [];

  return (
    <div className="flex flex-col gap-6">
      <PageTitle
        title={p.title}
        intro={[t?.name ?? p.kind, p.session].filter(Boolean).join(' · ')}
        actions={<>{p.slug && !p.hidden && <AdminButton href={`/programmes/${p.slug}`} icon="open_in_new" variant="outlined" external>On the site</AdminButton>}<AdminButton href={`/backoffice/programmes/${p._id}/details`} icon="edit" variant="outlined">More details</AdminButton></>}
      />
      <ProgrammesTabs current="programmes" />
      {sp.saved && SAVED[sp.saved] && <Notice>{SAVED[sp.saved]}</Notice>}
      {p.hidden && <Notice tone="warn" title="Hidden">This programme isn’t on the website or in any email.</Notice>}
      {!t && <Notice tone="warn" title="No programme type">Choose its type below to get sermon slots.</Notice>}

      {t?.hasSermons && slots.length > 0 && (
        <Panel title="Ministers and sermons">
          <p className="mb-4 text-body-md text-on-surface-variant">Plan who’s ministering any time. Each sermon opens for adding {t.sermonModel === 'days' ? 'the day after it’s preached' : 'the day after the programme ends'}.</p>
          <MinistersForm programmeId={p._id} slots={slots} days={days} />
          <div className="mt-6 flex flex-col gap-3">
            <h3 className="text-title-sm font-semibold">Sermons</h3>
            {slots.map((s) => <SlotSermonForm key={s.key} programmeId={p._id} slot={s} programmeTitle={p.title} />)}
          </div>
          {p.slug && <p className="mt-4 text-body-sm"><Link href={`/media?programme=${encodeURIComponent(p.slug)}`} className="font-semibold text-primary underline" target="_blank">All sermons from this programme on the site</Link></p>}
        </Panel>
      )}
      {t && !t.hasSermons && <Notice>{t.name} programmes have no sermons, ministers or livestream: just the dates, a short description and photos.</Notice>}

      <Panel title="Photos">
        <Photos programmeId={p._id} initial={p.galleryPhotos} />
      </Panel>

      <Panel title="Edit the programme">
        <ProgrammeForm types={types} submitLabel="Save changes" initial={{
          _id: p._id, type: t?.slug ?? '', session: p.session ?? '', title: p.title, startDate: start, endDate: end, startTime: p.allDay ? '' : timeOf(p.start),
          venue: p.venue ?? '', summary: p.summary ?? '', livestreamUrl: p.livestreamUrl ?? '', ministers: t?.sermonModel === 'ministers' ? Math.max(1, p.slots.length) : 1, flyerUrl: p.flyerUrl,
        }} />
      </Panel>

      <Panel title={p.hidden ? 'Show it again' : 'Hide from the website'}>
        <p className="mb-3 text-body-md text-on-surface-variant">{p.hidden ? 'It comes back on the website and in reminders.' : 'Nothing is deleted: it stays here, but disappears from the website, the calendar and every email, and its planned reminders stop.'}</p>
        <form action={setProgrammeHidden}>
          <input type="hidden" name="_id" value={p._id} />
          <input type="hidden" name="hidden" value={String(!p.hidden)} />
          {p.hidden ? <AdminButton variant="outlined" icon="visibility">Show on the website</AdminButton> : <ConfirmButton question={`Hide “${p.title}” from the website and every email?`} icon="visibility">Hide from the website</ConfirmButton>}
        </form>
        {p.hidden && <p className="mt-2"><StatusPill tone="off">Hidden</StatusPill></p>}
      </Panel>
    </div>
  );
}
