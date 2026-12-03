import 'server-only';
import { redirect } from 'next/navigation';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getStaff, type StaffRole } from '@/lib/supabase/server';
import { integrations } from '@/lib/integrations';

/**
 * Preview mode: on `npm run dev` with no Supabase keys, the admin dashboard opens without a login so the
 * team can see it. Lists are empty and nothing saves. Never on a production build.
 */
export const PREVIEW = process.env.NODE_ENV === 'development' && !integrations.supabaseAuth;

export type Admin = {
  /** Supabase client acting as the signed-in user (RLS applies); null in preview */
  sb: SupabaseClient | null;
  userId: string | null;
  email: string;
  role: StaffRole;
  preview: boolean;
};

/** The signed-in staff member, the preview user, or null (not signed in / no role). */
export async function getAdmin(): Promise<Admin | null> {
  if (PREVIEW) return { sb: null, userId: null, email: 'preview (Supabase not connected)', role: 'owner', preview: true };
  const staff = await getStaff();
  if (!staff?.role) return null;
  return { sb: staff.sb, userId: staff.user.id, email: staff.user.email ?? '', role: staff.role, preview: false };
}

/** Server-side role check for a staff page. RLS enforces the same rule in the database. */
export async function requireRole(roles: readonly StaffRole[]): Promise<Admin> {
  const admin = await getAdmin();
  if (!admin) {
    const staff = await getStaff();
    redirect(staff ? '/backoffice' : '/backoffice/login');
  }
  if (!roles.includes(admin.role)) redirect('/backoffice');
  return admin;
}

export const when = (iso: string) =>
  new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));

/** Who may open each admin section (the nav and the pages both use this). */
export const ACCESS = {
  overview: ['owner', 'admin', 'treasurer'],
  newsletters: ['owner', 'admin'],
  subscribers: ['owner', 'admin'],
  messages: ['owner', 'admin'],
  prayer: ['owner'],
  fellowships: ['owner', 'admin'],
  content: ['owner', 'admin'],
  payments: ['owner', 'treasurer'],
} as const satisfies Record<string, readonly StaffRole[]>;

export const can = (role: StaffRole, section: keyof typeof ACCESS) => (ACCESS[section] as readonly StaffRole[]).includes(role);
