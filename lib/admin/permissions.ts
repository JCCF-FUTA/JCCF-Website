/**
 * Who may do what in the back office (Group 9 A6). Everyone in public.executives may use Home, Inbox,
 * Content, Messages and People, and the everyday Settings cards. Admins (executives.is_admin, set in the
 * SQL editor) may also open Settings → Advanced and Settings → System, and remove back office access.
 *
 * The rules are enforced on the server (pages, route handlers and server actions call requireAdmin /
 * isAdminOnly) and in the database (is_admin() policies on executives); hiding links is only a courtesy.
 */

/** Settings → Advanced: the generic content types that only admins edit. */
export const ADVANCED_KEYS = ['programme-types', 'units', 'leaders'] as const;
export const isAdvancedKey = (key: string) => (ADVANCED_KEYS as readonly string[]).includes(key);

/** Addresses only admins may open. Anything under them too. */
export const ADMIN_ONLY_PATHS = [
  '/backoffice/settings/system',
  '/backoffice/settings/advanced',
  '/backoffice/settings/access',
  '/backoffice/settings/programme-types',
  '/backoffice/settings/units',
  '/backoffice/leaders',
] as const;

export function isAdminOnlyPath(path: string): boolean {
  return ADMIN_ONLY_PATHS.some((p) => path === p || path.startsWith(`${p}/`));
}

export const ADMINS_ONLY = 'Only an admin can do that. Ask one of the admins.';
export const SUPER_ADMIN_ONLY = 'Only the super admin can manage administrator access.';
