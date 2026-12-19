import { typesForNewProgramme } from '@/lib/programmes/programme-types';
import { getProgrammeTypes } from '@/lib/programmes/types-data';
import { requireExecutive } from '../../guard';
import { PageTitle, Panel } from '../../ui';
import { ProgrammeForm } from '../ProgrammeForm';

/** New programme: pick the type, and the sermon slots follow. Programmes can be planned years ahead. */
export default async function NewProgramme() {
  const { sb } = await requireExecutive();
  const types = typesForNewProgramme(await getProgrammeTypes());
  // The session comes from the stored current session (strike sessions span two years), never from today's year.
  const current = sb ? (await sb.from('sessions').select('label').eq('is_current', true).maybeSingle()).data as { label: string } | null : null;
  return (
    <div className="flex flex-col gap-6">
      <PageTitle title="New programme" intro="Choose the type first: it decides the sermon slots. You can plan the ministers now and add each sermon after it’s preached." />
      <Panel>
        <ProgrammeForm types={types} submitLabel="Create programme" initial={{ type: '', session: current?.label ?? '', title: '', startDate: '', endDate: '', startTime: '', venue: '', summary: '', livestreamUrl: '', ministers: 1 }} />
      </Panel>
    </div>
  );
}
