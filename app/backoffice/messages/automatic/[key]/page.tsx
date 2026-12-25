import { notFound } from 'next/navigation';
import { EMAIL_TEMPLATE_DETAILS, templateDefaults } from '@/lib/email-templates/catalog';
import { EMAIL_TEMPLATE_VARIABLES, emailTemplateText, type EmailTemplateKey } from '@/lib/email-templates/variables';
import { EMPTY_DOC, normaliseDraft } from '@/lib/newsletter/content';
import { integrations } from '@/lib/integrations';
import { requireExecutive } from '@/app/backoffice/guard';
import { CampaignEditor } from '@/app/backoffice/newsletters/editor/CampaignEditor';
import { PreviewPane } from '@/app/backoffice/newsletters/editor/PreviewPane';
import { createMissingAutomaticTemplate } from '@/app/backoffice/settings/emails/actions';
import { AutomaticTestPanel } from './AutomaticTestPanel';
import { AutomaticVersions } from './AutomaticVersions';
import { Notice } from '@/app/backoffice/ui';

export const dynamic = 'force-dynamic';

const textDoc = (text: string) => ({ type: 'doc', content: text.split('\n').map((line) => ({ type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] })) });

export default async function AutomaticEmailPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ error?: string }> }) {
  const { key: rawKey } = await params;
  const { error: pageError } = await searchParams;
  const fallback = templateDefaults(rawKey);
  if (!fallback) notFound();
  const key = rawKey as EmailTemplateKey;
  const admin = await requireExecutive();
  const { data, error: readError } = admin.sb
    ? await admin.sb.from('email_templates').select('subject,body,active,version').eq('key', key).maybeSingle()
    : { data: null, error: null };
  const body = data?.body && typeof data.body === 'object' ? data.body as Record<string, unknown> : {};
  const text = data ? emailTemplateText(body) : fallback.text;
  const doc = body.doc && typeof body.doc === 'object' ? body.doc : textDoc(text || fallback.text);
  const draft = normaliseDraft({
    template: 'newsletter', subject: data?.subject ?? fallback.subject, preheader: typeof body.preheader === 'string' ? body.preheader : '',
    signature_office: typeof body.signatureOffice === 'string' ? body.signatureOffice : 'Household Executive',
    content: { doc: doc ?? EMPTY_DOC, hero: body.hero, files: body.files },
  });
  const { data: versions } = admin.sb ? await admin.sb.from('email_template_versions').select('version,created_at,updated_by').eq('template_key', key).order('version', { ascending: false }).limit(20) : { data: [] };
  const detail = EMAIL_TEMPLATE_DETAILS[key];
  return <div className="flex flex-col gap-8">
    {pageError && <Notice tone="error" title="Couldn’t complete that action">{pageError}</Notice>}
    {readError && <Notice tone="error" title="Couldn’t load this template">{readError.message}</Notice>}
    {!data && !readError && admin.sb && <section role="status" className="flex flex-col items-start gap-3 rounded-bo-md border border-bo-line bg-bo-surface p-4">
      <p className="text-bo-body">This automatic email template is missing from Supabase. The preview below uses the default text in the code and cannot be saved or sent until the template is created.</p>
      <form action={createMissingAutomaticTemplate.bind(null, key)}>
        <button type="submit" className="state-layer inline-flex min-h-11 items-center rounded-bo-pill bg-bo-ink px-4 text-bo-nav font-semibold text-bo-on-ink">Create from default text</button>
      </form>
    </section>}
    {!admin.sb && <Notice tone="warn" title="Preview only">Supabase is not connected, so changes cannot be saved or sent.</Notice>}
    <CampaignEditor id={key} canSave={!!admin.sb && !!data && !readError} initial={draft} initialTested={false} canUpload={integrations.cloudinaryUpload}
      automatic={{ key, name: fallback.name, when: detail.when, audience: detail.audience, variables: EMAIL_TEMPLATE_VARIABLES[key] }}
      renderPreview={(value) => <PreviewPane draft={value} />}
      renderSend={(state) => <AutomaticTestPanel templateKey={key} state={state} enabled={!!admin.sb && !!data && !readError} />} />
    <AutomaticVersions templateKey={key} rows={(versions ?? []) as { version: number; created_at: string; updated_by: string | null }[]} />
  </div>;
}
