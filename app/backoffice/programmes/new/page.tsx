import { getProgrammeTypes } from '@/lib/programmes/types-data';
import { requireExecutive } from '../../guard';
import { PageTitle, Panel } from '../../ui';
import { ProgrammeForm } from '../ProgrammeForm';
import { ProgrammesTabs } from '../Tabs';

/** New programme: pick the type, and the sermon slots follow. Programmes can be planned years ahead. */
export default async function NewProgramme() {
  await requireExecutive();
  const types = await getProgrammeTypes();
  const year = new Date().getFullYear();
  return (
    <div className="flex flex-col gap-6">
      <PageTitle title="New programme" intro="Choose the type first: it decides the sermon slots. You can plan the ministers now and add each sermon after it’s preached." />
      <ProgrammesTabs current="programmes" />
      <Panel>
        <ProgrammeForm types={types} submitLabel="Create programme" initial={{ type: '', session: `${year}/${year + 1}`, title: '', startDate: '', endDate: '', startTime: '', venue: '', summary: '', livestreamUrl: '', ministers: 1 }} />
      </Panel>
    </div>
  );
}
