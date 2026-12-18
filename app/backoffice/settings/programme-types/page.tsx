import ContentListPage from '../../[type]/page';

/** Settings → Programme types: the generic list, at its Settings address. */
export default function ProgrammeTypesPage({ searchParams }: { searchParams: Promise<{ q?: string; saved?: string; deleted?: string; error?: string }> }) {
  return ContentListPage({ params: Promise.resolve({ type: 'programme-types' }), searchParams });
}
