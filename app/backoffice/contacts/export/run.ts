import 'server-only';
import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadContext, type ListContext } from '@/lib/lists/data';
import type { ExportFile } from '@/lib/lists/export-run';
import { fellowshipRefs } from '@/lib/lists/fellowships';
import { getAdmin } from '../../guard';

/**
 * Shared by the export downloads: only a signed-in executive gets a file; it is never cached anywhere.
 * The file name is ASCII (built from office names and the date), so it goes in the header as is.
 */
export async function exportResponse(build: (sb: SupabaseClient, ctx: ListContext, actor: string) => Promise<ExportFile>) {
  const admin = await getAdmin();
  if (!admin) return new NextResponse('Sign in as an executive to export.', { status: 401 });
  if (!admin.sb) return new NextResponse('Supabase isn’t connected.', { status: 503 });
  try {
    const ctx = await loadContext(admin.sb, await fellowshipRefs());
    const file = await build(admin.sb, ctx, admin.email);
    const body = typeof file.body === 'string' ? file.body : new Blob([file.body as Uint8Array<ArrayBuffer>]);
    return new NextResponse(body, {
      headers: {
        'Content-Type': file.contentType,
        'Content-Disposition': `attachment; filename="${file.filename.replace(/[^\w.-]/g, '-')}"`,
        'Cache-Control': 'no-store, private',
        'X-Robots-Tag': 'noindex',
      },
    });
  } catch (e) {
    return new NextResponse(`The export couldn’t be made: ${(e as Error).message}`, { status: 500 });
  }
}
