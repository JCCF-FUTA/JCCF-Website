'use server';

import { getSiteSettings } from '@/lib/data';
import { normaliseDraft, PRESIDENTS_LIST, REASON_TEXT, type Draft } from '@/lib/newsletter/content';
import { fillParams, PREVIEW_PARAMS, renderCampaign } from '@/lib/newsletter/render';
import { SITE } from '@/lib/site';
import { getAdmin } from '../guard';

export type PreviewResult = { ok: true; html: string; text: string } | { ok: false; error: string };

/**
 * Live preview beside the editor: the exact HTML the renderer will freeze at send time, with the
 * per-person placeholders filled with sample values. Nothing is saved or sent.
 */
export async function previewDraft(input: Draft): Promise<PreviewResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, error: 'Signed out. Sign in again to see the preview.' };
  try {
    const year = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', year: 'numeric' }).format(new Date());
    const samples: Record<string, string> = { first_name: 'Ada', sender_name: 'Ada', programme: 'Household Night', year, date_without_year: '25 December', count_changed: '2', list_items: 'Example opportunity · deadline 30 January', review_link: `${SITE.url}/backoffice/scholarships`, unsubscribe_link: `${SITE.url}/unsubscribe`, programme_link: `${SITE.url}/programmes` };
    const raw = JSON.stringify(input).replace(/{{\s*([a-z][a-z0-9_]*)\s*}}/g, (token, name: string) => name in samples ? JSON.stringify(samples[name]).slice(1, -1) : token);
    const sampleDraft = JSON.parse(raw) as Draft;
    const d = normaliseDraft({ ...sampleDraft, signature_office: sampleDraft.signatureOffice });
    const { socials } = await getSiteSettings();
    const { html, text } = await renderCampaign(d, { socials });
    const a = d.audience;
    const reason = a.subscribers ? REASON_TEXT.subscribed
      : a.contactLists.some((c) => c.slug === PRESIDENTS_LIST) ? REASON_TEXT.president
      : a.lists.length || a.contactLists.length ? REASON_TEXT.imported : REASON_TEXT.direct;
    const params = { ...PREVIEW_PARAMS, reason };
    // Links open in a new tab instead of inside the preview frame.
    return { ok: true, html: fillParams(html, params).replace('<head>', '<head><base target="_blank">'), text: fillParams(text, params) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
