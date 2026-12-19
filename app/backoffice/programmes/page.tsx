import Link from 'next/link';
import { getProgrammeTypes } from '@/lib/programmes/types-data';
import { requireExecutive } from '../guard';
import { AdminButton, Empty, Notice, PageTitle, StatusPill } from '../ui';
import { dayOf, listProgrammes, sermonFor, typeOf } from './data';

const nice = (d: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));

/** Programmes & Sermons → Programmes: coming up first, then past, with how many sermons are in. */
export default async function ProgrammesPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  await requireExecutive();
  const sp = await searchParams;
  const [list, types] = await Promise.all([listProgrammes(), getProgrammeTypes()]);
  const today = dayOf(new Date().toISOString());
  const rows = (list ?? []).map((p) => {
    const t = typeOf(p, types);
    const end = dayOf(p.end ?? p.start);
    const added = p.slots.filter((s) => sermonFor(p, s)).length;
    return { p, t, end, added, upcoming: end >= today };
  });
  const upcoming = rows.filter((r) => r.upcoming).reverse();
  const past = rows.filter((r) => !r.upcoming);

  const Row = ({ r }: { r: (typeof rows)[number] }) => (
    <li className="flex flex-col gap-1 py-3 medium:flex-row medium:items-center medium:gap-4">
      <div className="min-w-0 flex-1">
        <Link href={`/backoffice/programmes/${r.p._id}`} className="font-semibold text-primary underline-offset-4 hover:underline">{r.p.title}</Link>
        <p className="text-body-sm text-on-surface-variant">{[r.t?.name ?? r.p.kind, r.p.session, `${nice(dayOf(r.p.start))}${r.end !== dayOf(r.p.start) ? ` – ${nice(r.end)}` : ''}`, r.p.venue].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {r.p.hidden && <StatusPill tone="off">Hidden</StatusPill>}
        {r.t?.hasSermons && r.p.slots.length > 0 && <StatusPill tone={r.added === r.p.slots.length ? 'ok' : r.upcoming ? 'neutral' : 'warn'}>{r.added} of {r.p.slots.length} sermons</StatusPill>}
      </div>
    </li>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageTitle title="Programmes & sermons" intro="Create a programme from its type: the sermon slots are made for you. After each day, add its sermon (audio, YouTube, Telegram) on the programme’s page." actions={<><AdminButton href="/backoffice/programmes/new" icon="add">New programme</AdminButton><AdminButton href="/backoffice/sermons" icon="mic" variant="outlined">All sermons</AdminButton><AdminButton href="/backoffice/programmes/import" icon="upload_file" variant="outlined">Import</AdminButton></>} />
      {list === null && <Notice tone="warn" title="Sanity isn’t connected">Add SANITY_API_WRITE_TOKEN to edit programmes.</Notice>}
      {sp.saved && <Notice>Saved.</Notice>}
      <section>
        <h2 className="mb-2 text-title-md font-semibold">Coming up</h2>
        {upcoming.length ? <ul className="divide-y divide-outline-variant rounded-2xl border border-outline-variant bg-surface px-4">{upcoming.map((r) => <Row key={r.p._id} r={r} />)}</ul> : <Empty>Nothing coming up. Add the next programme.</Empty>}
      </section>
      <section>
        <h2 className="mb-2 text-title-md font-semibold">Past</h2>
        {past.length ? <ul className="divide-y divide-outline-variant rounded-2xl border border-outline-variant bg-surface px-4">{past.map((r) => <Row key={r.p._id} r={r} />)}</ul> : <Empty>No past programmes yet.</Empty>}
      </section>
    </div>
  );
}
