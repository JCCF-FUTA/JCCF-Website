import { NextResponse, type NextRequest } from 'next/server';
import { getStaff, supabaseServer } from '@/lib/supabase/server';

/** Google sends people back here after "Sign in with Google". Finish the sign-in, then check the list. */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const sb = await supabaseServer();
  if (!code || !sb) return NextResponse.redirect(new URL('/backoffice/login?error=1', url));

  const { error } = await sb.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(new URL('/backoffice/login?error=1', url));

  const staff = await getStaff();
  return NextResponse.redirect(new URL(staff?.executive ? '/backoffice' : '/backoffice/not-on-the-list', url));
}
