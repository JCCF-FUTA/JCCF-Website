import ContentListPage from '../../[type]/page';

/** Settings → Units: the generic list, at its Settings address (/backoffice/units redirects here). */
export default function UnitsPage({ searchParams }: { searchParams: Promise<{ q?: string; saved?: string; deleted?: string; error?: string }> }) {
  return ContentListPage({ params: Promise.resolve({ type: 'units' }), searchParams });
}
