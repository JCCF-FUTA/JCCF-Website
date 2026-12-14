import { NextResponse } from 'next/server';
import { savePreferences } from '@/lib/newsletter/preferences';
import { isToken, resubscribe, unsubscribe } from '@/lib/newsletter/unsubscribe';

/**
 * POST /api/unsubscribe?t=TOKEN
 * - One-click unsubscribe (RFC 8058): mail apps POST "List-Unsubscribe=One-Click"; answers 200.
 * - The /unsubscribe page's forms (from=page): unsubscribe, action=resubscribe, or action=preferences
 *   ("Manage your emails"); answers with a redirect back to the page, so it works without JavaScript.
 * GET never changes anything (link scanners open links), so it only sends people to the page.
 */
export async function POST(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get('t');
  const form = await req.formData().catch(() => null);
  const fromPage = form?.get('from') === 'page';
  const raw = form?.get('action');
  const action = raw === 'resubscribe' || raw === 'preferences' ? raw : 'unsubscribe';
  const back = (q: string) => NextResponse.redirect(new URL(`/unsubscribe?t=${encodeURIComponent(token ?? '')}&${q}`, url), 303);

  if (!isToken(token)) return fromPage ? back('error=link') : new NextResponse('Invalid link', { status: 400 });
  if (action === 'preferences' && form) return back((await savePreferences(token, form)) ? 'saved=1' : 'error=notfound');
  const sub = action === 'resubscribe' ? await resubscribe(token) : await unsubscribe(token);
  if (!sub) return fromPage ? back('error=notfound') : new NextResponse('Not found', { status: 404 });
  if (fromPage) return back(action === 'resubscribe' ? 'resubscribed=1' : 'done=1');
  return new NextResponse('You are unsubscribed from JCCF FUTA emails.', { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

export function GET(req: Request) {
  const url = new URL(req.url);
  return NextResponse.redirect(new URL(`/unsubscribe?t=${encodeURIComponent(url.searchParams.get('t') ?? '')}`, url), 303);
}
