import { notFound } from 'next/navigation';
import { EMAIL_TEMPLATE_DETAILS, templateDefaults } from '@/lib/email-templates/catalog';
import { EMAIL_TEMPLATE_VARIABLES, emailTemplateText, type EmailTemplateKey } from '@/lib/email-templates/variables';
import { EMPTY_DOC, normaliseDraft } from '@/lib/newsletter/content';
import { integrations } from '@/lib/integrations';
import { requireExecutive } from '@/app/backoffice/guard';
import { CampaignEditor } from '@/app/backoffice/newsletters/editor/CampaignEditor';
import { PreviewPane } from '@/app/backoffice/newsletters/editor/PreviewPane';
import { AutomaticTestPanel } from './AutomaticTestPanel';
import { AutomaticVersions } from './AutomaticVersions';

export const dynamic = 'force-dynamic';

const textDoc = (text: string) => ({ type: 'doc', content: text.split('\n').map((line) => ({ type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] })) });

export default async function AutomaticEmailPage({ params }: { params: Promise<{ key: string }> }) {
  const { key: rawKey } = await params;
  const fallback = templateDefaults(rawKey);
  if (!fallback) notFound();
  const key = rawKey as EmailTemplateKey;
  const admin = await requireExecutive();
  const { data } = admin.sb ? await admin.sb.from('email_templates').select('subject,body,active,version').eq('key', key).maybeSingle() : { data: null };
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
    {!data && <p role="status" className="rounded-bo-md border border-bo-line bg-bo-surface p-4 text-bo-body text-bo-ink-muted">Preview mode: this email template is not connected to Supabase, so changes won’t be saved or sent.</p>}
    <CampaignEditor id={key} canSave={!!admin.sb} initial={draft} initialTested={false} canUpload={integrations.cloudinaryUpload}
      automatic={{ key, name: fallback.name, when: detail.when, audience: detail.audience, variables: EMAIL_TEMPLATE_VARIABLES[key] }}
      renderPreview={(value) => <PreviewPane draft={value} />}
      renderSend={(state) => <AutomaticTestPanel templateKey={key} state={state} enabled={!!admin.sb} />} />
    <AutomaticVersions templateKey={key} rows={(versions ?? []) as { version: number; created_at: string; updated_by: string | null }[]} />
  </div>;
}
