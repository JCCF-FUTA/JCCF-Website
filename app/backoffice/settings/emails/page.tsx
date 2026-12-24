import Link from 'next/link';
import { EMAIL_TEMPLATES } from '@/lib/email-templates/catalog';
import { EMAIL_TEMPLATE_VARIABLES, type EmailTemplateKey } from '@/lib/email-templates/variables';
import { emailTemplateText } from '@/lib/email-templates/variables';
import { Notice, PageTitle } from '../../ui';
import { requireExecutive } from '../../guard';
import { lagosDayOf } from '@/lib/automations/dates';
import { restoreTemplate, saveTemplate, sendTemplateTest } from './actions';
import { TemplateBodyEditor } from './TemplateBodyEditor';

export const dynamic = 'force-dynamic';

export default async function EmailsPage({ searchParams }: { searchParams: Promise<{ key?: string; error?: string; saved?: string; tested?: string }> }) {
  const { sb } = await requireExecutive();
  const sp = await searchParams;
  const selected = EMAIL_TEMPLATES.some((t) => t.key === sp.key) ? sp.key as EmailTemplateKey : EMAIL_TEMPLATES[0].key;
  const fallback = EMAIL_TEMPLATES.find((t) => t.key === selected)!;
  const { data } = sb ? await sb.from('email_templates').select('subject,body,variables,version,updated_at').eq('key', selected).maybeSingle() : { data: null };
  const text = data ? emailTemplateText(data.body) || fallback.text : fallback.text;
  const subject = data?.subject ?? fallback.subject;
  const { data: versions } = sb ? await sb.from('email_template_versions').select('version,created_at,updated_by').eq('template_key', selected).order('version', { ascending: false }).limit(10) : { data: [] };
  const { data: holidayRows } = sb ? await sb.from('holiday_sends').select('send_key,status') : { data: [] };
  const holidayCounts = (holidayRows ?? []).reduce((acc: Record<string, number>, row: { send_key: string; status: string }) => { const k = `${row.send_key}:${row.status}`; acc[k] = (acc[k] ?? 0) + 1; return acc; }, {});
  const { data: queuedHolidays } = sb ? await sb.from('scheduled_messages').select('audience_size,sent_count').eq('kind', 'holiday').in('status', ['planned', 'ready']).gte('due_date', lagosDayOf()) : { data: [] };
  const queueCount = (queuedHolidays ?? []).reduce((n: number, row: { audience_size: number | null; sent_count: number | null }) => n + Math.max(0, (row.audience_size ?? 0) - (row.sent_count ?? 0)), 0);
  return <div className="flex flex-col gap-6">
    <PageTitle title="Emails" intro="Edit automatic email templates. Changes are used by connected send paths after saving; test emails go only to the first two admin addresses." />
    {sp.error && <Notice tone="error" title="Couldn’t complete that action">{sp.error}</Notice>}
    {sp.saved && <Notice tone="success" title="Saved">The active template and a version snapshot were saved.</Notice>}
    {sp.tested && <Notice tone="success" title="Test sent">The preview was sent to the first two admin addresses.</Notice>}
    <section className="rounded-bo-md border border-bo-line bg-bo-surface p-4"><h2 className="font-semibold">Holiday send counts</h2><p className="mt-1 text-bo-small text-bo-ink-muted">Recipients waiting in the holiday queue: {queueCount}. Recipient names and addresses are not shown here.</p><ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-bo-small">{Object.entries(holidayCounts).map(([k, n]) => <li key={k}>{k.replace(':', ' · ')}: {n}</li>)}{!Object.keys(holidayCounts).length && <li>No holiday sends logged yet.</li>}</ul></section>
    <nav aria-label="Email templates" className="flex flex-wrap gap-2">{EMAIL_TEMPLATES.map((t) => <Link key={t.key} href={`/backoffice/settings/emails?key=${t.key}`} aria-current={selected === t.key ? 'page' : undefined} className={`min-h-11 rounded-bo-pill border px-4 py-2 text-bo-nav font-semibold ${selected === t.key ? 'border-bo-brand-strong bg-bo-brand-tint text-bo-brand-strong' : 'border-bo-line bg-bo-surface'}`}>{t.name}</Link>)}</nav>
    <section className="rounded-bo-xl border border-bo-line bg-bo-surface p-5">
      <h2 className="text-bo-title font-semibold">{fallback.name}</h2>
      <p className="my-2 text-bo-body text-bo-ink-muted">Allowed variables: {EMAIL_TEMPLATE_VARIABLES[selected].length ? EMAIL_TEMPLATE_VARIABLES[selected].map((v) => <code key={v} className="mr-2 rounded-bo-sm bg-bo-surface-muted px-1">{'{{'}{v}{'}}'}</code>) : 'none'}</p>
      <form action={saveTemplate} className="flex max-w-3xl flex-col gap-4">
        <input type="hidden" name="key" value={selected} />
        <label className="flex flex-col gap-1 text-bo-body-strong">Subject<input required name="subject" defaultValue={subject} maxLength={200} className="min-h-12 rounded-bo-md border border-bo-line bg-bo-surface px-3" /></label>
        <div className="flex flex-col gap-1 text-bo-body-strong"><span>Message</span><TemplateBodyEditor value={text} initialDoc={(data?.body && typeof data.body === 'object' ? (data.body as { doc?: unknown }).doc : undefined)} variables={EMAIL_TEMPLATE_VARIABLES[selected]} /></div>
        <div className="flex flex-wrap gap-2"><button className="min-h-12 rounded-bo-md bg-bo-brand-strong px-5 font-semibold text-bo-on-brand">Save template</button></div>
      </form>
      <form action={sendTemplateTest} className="mt-3"><input type="hidden" name="key" value={selected} /><button className="min-h-11 rounded-bo-pill border border-bo-line px-4 font-semibold">Send test to me</button></form>
      <h3 className="mt-8 font-semibold">Version history</h3>
      {!versions?.length ? <p className="mt-2 text-bo-body text-bo-ink-muted">No saved versions yet.</p> : <ul className="mt-2 divide-y divide-bo-line">{versions.map((v) => <li key={v.version} className="flex min-h-12 items-center justify-between gap-3 py-2 text-bo-body"><span>Version {v.version} · {new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(v.created_at))}</span><form action={restoreTemplate}><input type="hidden" name="key" value={selected} /><input type="hidden" name="version" value={v.version} /><button className="font-semibold text-bo-brand-strong">Restore</button></form></li>)}</ul>}
    </section>
  </div>;
}
