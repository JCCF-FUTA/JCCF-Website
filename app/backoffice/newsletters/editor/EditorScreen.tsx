'use client';

import type { Draft } from '@/lib/newsletter/content';
import { CampaignEditor } from './CampaignEditor';
import { PreviewPane } from './PreviewPane';
import { SendPanel, type ContactListOption, type SavedList } from './SendPanel';

/** Client wrapper: the editor, its live preview, and who it goes to + test + send. */
export function EditorScreen({ lists = [], contactLists = [], subscribers = 0, canSend = false, budget, ...props }: {
  id: string | null;
  canSave?: boolean;
  initial: Draft;
  initialTested: boolean;
  canUpload: boolean;
  lists?: SavedList[];
  contactLists?: ContactListOption[];
  subscribers?: number;
  canSend?: boolean;
  budget?: React.ReactNode;
}) {
  return (
    <CampaignEditor
      {...props}
      headerExtra={budget}
      renderPreview={(draft) => <PreviewPane draft={draft} />}
      // Preview mode (no database) shows the panel switched off.
      renderSend={(s) => <SendPanel id={s.id} s={s} lists={lists} contactLists={contactLists} subscribers={subscribers} canSend={canSend && (props.canSave ?? !!props.id)} />}
    />
  );
}
