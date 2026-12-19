import { redirect } from 'next/navigation';

/** Start new session moved to Settings → New generation (Group 9). */
export default function OldNewSessionPage() {
  redirect('/backoffice/settings/new-generation/start');
}
