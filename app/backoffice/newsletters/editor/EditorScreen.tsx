'use client';

import type { Draft } from '@/lib/newsletter/content';
import { CampaignEditor } from './CampaignEditor';

/** Client wrapper: the editor plus the preview and sending panels added in later steps. */
export function EditorScreen(props: { id: string | null; initial: Draft; initialTested: boolean; canUpload: boolean }) {
  return <CampaignEditor {...props} />;
}
