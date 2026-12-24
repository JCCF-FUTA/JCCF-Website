import 'server-only';
import { redirect } from 'next/navigation';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getStaff } from '@/lib/supabase/server';
import { integrations } from '@/lib/integrations';

/**
 * Preview mode: on `npm run dev` with no Supabase keys, the backoffice opens without a login so the
 * team can see it. Lists are empty. Never on a production build.
 */
export const PREVIEW = process.env.NODE_ENV === 'development' && !integrations.supabaseAuth;

/**
 * Who may use the backoffice: only Google accounts listed in public.executives (and not removed). The
 * database enforces the same rule (RLS + is_executive()). Admins (executives.is_admin, Group 9) may also
 * open Settings → Advanced and System and remove access (lib/admin/permissions.ts).
 */
export type Admin = {
  /** Supabase client acting as the signed-in executive (RLS applies); null in preview */
  sb: SupabaseClient | null;
  userId: string | null;
  email: string;
  /** The person's name from Google, for "Done by …" */
  name: string | null;
  preview: boolean;
  /** An admin (executives.is_admin). Before migration 0019 there are no admins yet: everyone counts as one, as before. */
  isAdmin: boolean;
  isSuperAdmin: boolean;
};

/** The signed-in executive, the preview user, or null (signed out, or signed in but not on the list). */
export async function getAdmin(): Promise<Admin | null> {
  if (PREVIEW) return { sb: null, userId: null, email: 'preview (Supabase not connected)', name: null, preview: true, isAdmin: true, isSuperAdmin: true };
  const staff = await getStaff();
  if (!staff?.executive) return null;
  const { data, error } = await staff.sb.rpc('is_admin');
  // The function only exists after migration 0019; until then nobody is marked, so keep the old behaviour.
  const isAdmin = error ? error.code === 'PGRST202' || error.code === '42883' : data === true;
  const superResult = await staff.sb.rpc('is_super_admin');
  const isSuperAdmin = !superResult.error && superResult.data === true;
  const meta = (staff.user.user_metadata ?? {}) as { full_name?: string; name?: string };
  return { sb: staff.sb, userId: staff.user.id, email: staff.user.email ?? '', name: meta.full_name ?? meta.name ?? null, preview: false, isAdmin, isSuperAdmin };
}

/** For every backoffice page and action: signed out → login; signed in but not listed → "not on the list". */
export async function requireExecutive(): Promise<Admin> {
  const admin = await getAdmin();
  if (admin) return admin;
  const staff = await getStaff();
  redirect(staff ? '/backoffice/not-on-the-list' : '/backoffice/login');
}

/** For admin-only pages and actions: non-admins are sent to Settings with a plain message. */
export async function requireAdmin(): Promise<Admin> {
  const admin = await requireExecutive();
  if (!admin.isAdmin) redirect(`/backoffice/settings?error=${encodeURIComponent('Only an admin can open that page.')}`);
  return admin;
}

export const when = (iso: string) =>
  new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
