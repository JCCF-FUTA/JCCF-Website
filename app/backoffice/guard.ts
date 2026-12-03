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
 * Who may use the backoffice: only Google accounts listed in public.executives. There are no roles;
 * everyone on the list sees everything. The database enforces the same rule (RLS + is_executive()).
 */
export type Admin = {
  /** Supabase client acting as the signed-in executive (RLS applies); null in preview */
  sb: SupabaseClient | null;
  userId: string | null;
  email: string;
  preview: boolean;
};

/** The signed-in executive, the preview user, or null (signed out, or signed in but not on the list). */
export async function getAdmin(): Promise<Admin | null> {
  if (PREVIEW) return { sb: null, userId: null, email: 'preview (Supabase not connected)', preview: true };
  const staff = await getStaff();
  if (!staff?.executive) return null;
  return { sb: staff.sb, userId: staff.user.id, email: staff.user.email ?? '', preview: false };
}

/** For every backoffice page and action: signed out → login; signed in but not listed → "not on the list". */
export async function requireExecutive(): Promise<Admin> {
  const admin = await getAdmin();
  if (admin) return admin;
  const staff = await getStaff();
  redirect(staff ? '/backoffice/not-on-the-list' : '/backoffice/login');
}

export const when = (iso: string) =>
  new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
