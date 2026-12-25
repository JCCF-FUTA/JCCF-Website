'use client';

import type { Draft } from '@/lib/newsletter/content';
import { CampaignEditor } from './CampaignEditor';
import type { ContactListOption, SavedList } from './SendPanel';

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
      lists={lists}
      contactLists={contactLists}
      subscribers={subscribers}
      canSend={canSend}
    />
  );
}
