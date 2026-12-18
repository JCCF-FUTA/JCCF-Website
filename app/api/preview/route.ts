import { draftMode } from 'next/headers';
import { redirect } from 'next/navigation';
import { getAdmin } from '@/app/backoffice/guard';

/**
 * Settings → Preview: shows the site with unsaved drafts, to the executive who pressed it only (a cookie in
 * their browser). Signed-in executives only; `to` must be a page of this site.
 */
export async function GET(request: Request) {
  const admin = await getAdmin();
  if (!admin) return new Response('Sign in to the backoffice first.', { status: 401 });
  const to = new URL(request.url).searchParams.get('to') ?? '/';
  if (!/^\/(?![/\\])[\w\-/]*$/.test(to)) return new Response('Not a page of this site.', { status: 400 });
  (await draftMode()).enable();
  redirect(to);
}
