import Link from 'next/link';
import { EMAIL_TEMPLATE_DETAILS, EMAIL_TEMPLATES } from '@/lib/email-templates/catalog';
import type { EmailTemplateKey } from '@/lib/email-templates/variables';
import { setAutomaticTemplateActive } from '@/app/backoffice/settings/emails/actions';

type Row = { key: string; active: boolean; updated_at: string | null; updated_by: string | null };
const formatEdited = (value: string | null) => value ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'Not edited';

export function AutomaticTemplateList({ rows, canPause }: { rows: Row[]; canPause: boolean }) {
  const found = new Map(rows.map((row) => [row.key, row]));
  return <section className="rounded-bo-xl border border-bo-line bg-bo-surface p-5 medium:p-6">
    <h2 className="text-bo-title font-semibold">Automatic email templates</h2>
    <p className="mt-1 text-bo-body text-bo-ink-muted">Edit the words and layout used by each automatic send path. Recipient groups stay controlled by the system.</p>
    <ul className="mt-4 divide-y divide-bo-line">
      {EMAIL_TEMPLATES.map((template) => {
        const row = found.get(template.key);
        const active = row?.active ?? false;
        const key = template.key as EmailTemplateKey;
        return <li key={key} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 large:flex-row large:items-center">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{template.name}</h3><span className={`rounded-bo-pill px-2.5 py-1 text-bo-caption font-semibold ${active ? 'bg-bo-success-tint text-bo-success' : 'bg-bo-surface-muted text-bo-ink-muted'}`}>{active ? 'Active' : 'Paused'}</span></div>
            <p className="text-bo-small text-bo-ink-muted"><code>{template.key}</code> · {EMAIL_TEMPLATE_DETAILS[key].when}</p>
            <p className="text-bo-small text-bo-ink-muted">Last edited {formatEdited(row?.updated_at ?? null)}{row?.updated_by ? ` by ${row.updated_by}` : ''}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={`/backoffice/messages/automatic/${key}`} className="inline-flex min-h-11 items-center rounded-bo-pill bg-bo-ink px-4 text-bo-nav font-semibold text-bo-on-ink">Edit</Link>
            {canPause && <form action={setAutomaticTemplateActive}><input type="hidden" name="key" value={key} /><input type="hidden" name="active" value={String(!active)} /><button className="inline-flex min-h-11 items-center rounded-bo-pill border border-bo-line px-4 text-bo-nav font-semibold">{active ? 'Pause' : 'Resume'}</button></form>}
          </div>
        </li>;
      })}
    </ul>
  </section>;
}
