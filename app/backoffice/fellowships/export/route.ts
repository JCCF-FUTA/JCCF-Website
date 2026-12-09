import { COLUMNS } from '@/lib/content/fellowship-sheet';
import { csvResponse, csvRow } from '@/lib/csv';
import { sanityWriteClient } from '@/lib/sanity/write';
import { getAdmin } from '../../guard';

type F = Record<string, unknown> & { meetings?: { day?: string; time?: string; label?: string }[] };

/** Every fellowship in Sanity as the fellowship sheet (same columns as the template): edit and import back. */
export async function GET() {
  if (!(await getAdmin())) return new Response('Sign in first.', { status: 401 });
  const client = sanityWriteClient();
  if (!client) return new Response('Sanity isn’t connected (SANITY_API_WRITE_TOKEN).', { status: 503 });
  const list = await client.fetch<F[]>(`*[_type == "fellowship" && !(_id in path("drafts.**"))] | order(name asc){ ..., "logoUrl": logo.asset->url }`);
  const cell: Record<string, (f: F) => unknown> = {
    short_name: (f) => f.shortName, president_name: (f) => f.presidentName, contact_phone: (f) => f.phone, whatsapp_link: (f) => f.whatsapp,
    logo_url: (f) => f.logoUrl, meetings: (f) => (f.meetings ?? []).map((m) => [m.day, m.time, m.label].filter(Boolean).join(' ')).join('; '),
    status: (f) => f.status ?? 'active', notes: () => '',
  };
  const lines = [csvRow([...COLUMNS]), ...list.map((f) => csvRow(COLUMNS.map((c) => (cell[c] ? cell[c](f) : f[c]) ?? '')))];
  return csvResponse(['﻿' + lines[0], ...lines.slice(1)], `jccf-fellowships-${new Date().toISOString().slice(0, 10)}.csv`);
}
