'use client';

import { usePathname } from 'next/navigation';
import { sitePath } from '@/lib/site-path';

/** usePathname(), with the home page always "/" (see lib/site-path.ts). */
export function useSitePath() {
  return sitePath(usePathname());
}
