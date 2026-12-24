import { requireExecutive } from '../../guard';
import { Notice, PageTitle } from '../../ui';
import { HOLIDAY_COPY } from '@/lib/automations/copy';
import { restoreBoxingTemplate, saveBoxingTemplate } from './actions';

export const dynamic = 'force-dynamic';

export default async function EmailsPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const { sb } = await requireExecutive();
  const sp = await searchParams;
  if (!sb) return <div className="flex flex-col gap-6"><PageTitle title="Emails" /><Notice tone="warn" title="Supabase isn’t connected">Connect Supabase and apply the Group 11 migration to edit templates.</Notice></div>;
  const initial = HOLIDAY_COPY['boxing-day'];
  const { data } = await sb.from('email_templates').select('subject,body,variables,version').eq('key', 'holiday_boxingday').maybeSingle();
  const body = data?.body as { line?: string } | null;
  const subject = data?.subject ?? initial.subject;
  const line = body?.line ?? initial.line;
  const variables = (data?.variables as string[] | undefined)?.join(',') ?? 'first_name';
  const { data: versions } = await sb.from('email_template_versions').select('version,created_at,updated_by').eq('template_key', 'holiday_boxingday').order('version', { ascending: false }).limit(10);
  return <div className="flex flex-col gap-6">
    <PageTitle title="Emails" intro="Edit automatic email wording. The Boxing Day greeting goes to active newsletter subscribers on 26 December." />
    {sp.error && <Notice tone="warn" title="Couldn’t save">{sp.error}</Notice>}
    {sp.saved && <Notice tone="success" title="Saved">The active greeting and a version snapshot were saved.</Notice>}
    <section className="rounded-bo-xl border border-bo-line bg-bo-surface p-5">
      <h2 className="text-bo-title font-semibold">Boxing Day greeting</h2>
      <p className="my-2 text-bo-body text-bo-ink-muted">Allowed variable: <code>{'{{first_name}}'}</code>. Leave it out to use the same message for everyone.</p>
      <form action={saveBoxingTemplate} className="flex max-w-3xl flex-col gap-4">
        <label className="flex flex-col gap-1 text-bo-body-strong">Subject<input required name="subject" defaultValue={subject} maxLength={200} className="min-h-12 rounded-bo-md border border-bo-line bg-bo-surface px-3" /></label>
        <label className="flex flex-col gap-1 text-bo-body-strong">Message<textarea required name="line" defaultValue={line} rows={6} className="rounded-bo-md border border-bo-line bg-bo-surface p-3" /></label>
        <input type="hidden" name="variables" value={variables} />
        <button className="min-h-12 self-start rounded-bo-md bg-bo-brand-strong px-5 font-semibold text-white">Save greeting</button>
      </form>
      <h3 className="mt-8 font-semibold">Version history</h3>
      {!versions?.length ? <p className="mt-2 text-bo-body text-bo-ink-muted">No saved versions yet.</p> : <ul className="mt-2 divide-y divide-bo-line">{versions.map((v) => <li key={v.version} className="flex min-h-12 items-center justify-between gap-3 py-2 text-bo-body"><span>Version {v.version} · {new Date(v.created_at).toLocaleString('en-GB')}</span><form action={restoreBoxingTemplate}><input type="hidden" name="version" value={v.version} /><button className="font-semibold text-bo-brand-strong">Restore</button></form></li>)}</ul>}
    </section>
  </div>;
}
