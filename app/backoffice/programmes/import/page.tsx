import { IMPORT_COLUMNS } from '@/lib/programmes/sermon-import';
import { requireExecutive } from '../../guard';
import { PageTitle, Panel } from '../../ui';
import { ProgrammesTabs } from '../Tabs';
import { ImportSermons } from './ImportSermons';

/** Programmes & Sermons → Import: past programmes and their sermons from the template spreadsheet. */
export default async function ImportPage() {
  await requireExecutive();
  return (
    <div className="flex flex-col gap-6">
      <PageTitle title="Import programmes and sermons" intro="One row per sermon. Rows with the same programme title and session become one programme. Importing the same file again changes nothing." />
      <ProgrammesTabs current="import" />
      <Panel>
        <p className="mb-4 text-body-md text-on-surface-variant">Columns, in any order: {IMPORT_COLUMNS.join(', ')}. The audio link is optional: you can upload audio later on each programme’s page. The template’s example rows are skipped. <a href="/templates/sermons-import-template.csv" download className="font-semibold text-primary underline">Download the template</a></p>
        <ImportSermons />
      </Panel>
    </div>
  );
}
