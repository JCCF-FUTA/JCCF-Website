import { ACCESS, requireRole, when } from '../guard';
import { AdminButton, Empty, PageTitle, StatusPill } from '../ui';

type Row = { id: number; email: string; source: string | null; created_at: string; brevo_synced_at?: string | null };

export default async function SubscribersPage() {
  const { sb } = await requireRole(ACCESS.subscribers);
  const res = sb ? await sb.from('newsletter_subscribers').select('*', { count: 'exact' }).order('created_at', { ascending: false }).limit(200) : null;
  const rows = (res?.data ?? []) as Row[];
  const total = res?.count ?? 0;
  const tracked = rows.some((r) => 'brevo_synced_at' in r); // column arrives with migration 0002

  return (
    <div>
      <PageTitle
        title="Subscribers"
        intro={`${total} people have signed up from the form above the footer on every page. Each one is added to the Brevo list, where newsletters are sent and people unsubscribe.`}
        actions={<>
          <AdminButton href="/backoffice/newsletters" icon="mail" variant="outlined">Newsletters</AdminButton>
          <AdminButton href="/backoffice/subscribers/export" icon="download" external>Export CSV</AdminButton>
        </>}
      />
      {!rows.length ? <Empty>No subscribers yet.</Empty> : (
        <div className="overflow-x-auto rounded-xl border border-outline-variant bg-surface">
          <table className="w-full text-left text-body-md">
            <thead><tr className="border-b border-outline-variant text-on-surface-variant">{['Email', ...(tracked ? ['Brevo'] : []), 'Joined from', 'Joined'].map((h) => <th key={h} className="p-3 font-semibold">{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} className="border-b border-outline-variant last:border-0">
                  <td className="p-3">{s.email}</td>
                  {tracked && <td className="p-3">{s.brevo_synced_at ? <StatusPill tone="ok">On the list</StatusPill> : <StatusPill tone="warn">Waiting</StatusPill>}</td>}
                  <td className="p-3">{s.source}</td>
                  <td className="p-3 whitespace-nowrap">{when(s.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total > 200 && <p className="mt-3 text-body-sm text-on-surface-variant">Showing the latest 200. The CSV export has everyone.</p>}
    </div>
  );
}
