'use client';

import type { Draft } from '@/lib/newsletter/content';
import { CampaignEditor } from './CampaignEditor';
import { PreviewPane } from './PreviewPane';

/** Client wrapper: the editor, its live preview, and (later steps) the sending panel. */
export function EditorScreen(props: { id: string | null; initial: Draft; initialTested: boolean; canUpload: boolean }) {
  return <CampaignEditor {...props} renderPreview={(draft) => <PreviewPane draft={draft} />} />;
}
