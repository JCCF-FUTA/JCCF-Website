'use server';

import { getSiteSettings } from '@/lib/data';
import { normaliseDraft, PRESIDENTS_LIST, REASON_TEXT, type Draft } from '@/lib/newsletter/content';
import { fillParams, PREVIEW_PARAMS, renderCampaign } from '@/lib/newsletter/render';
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
    const d = normaliseDraft({ ...input, signature_office: input.signatureOffice });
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
