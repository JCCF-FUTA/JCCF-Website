import { redirect } from 'next/navigation';

/** Leadership is managed in the contact lists now (Household Executives and JCCF Unit Assistants). */
export default function LeadershipAdminPage() {
  redirect('/backoffice/contacts/household-executives');
}
