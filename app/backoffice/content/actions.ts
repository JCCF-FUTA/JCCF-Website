'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { sanityWriteClient } from '@/lib/sanity/write';
import { audit } from '@/lib/lists/audit';
import { getAdmin } from '../guard';

export type LiveState = { error?: string; ok?: string; isLive?: boolean } | undefined;

/** Turn the "We are live" banner on or off (Site settings in Sanity). */
export async function setLive(_: LiveState, form: FormData): Promise<LiveState> {
  const admin = await getAdmin();
  if (!admin) return { error: 'Sign in with a backoffice Google account first.' };
  const client = sanityWriteClient();
  if (!client) return { error: 'Needs Sanity and SANITY_API_WRITE_TOKEN (see the README).' };

  const isLive = form.get('isLive') === 'on';
  const liveTitle = String(form.get('liveTitle') ?? '').trim().slice(0, 120);
  const liveVideoId = String(form.get('liveVideoId') ?? '').trim();
  // Accept a full YouTube link too and keep just the ID
  const id = liveVideoId.match(/(?:v=|youtu\.be\/|live\/)([\w-]{11})/)?.[1] ?? liveVideoId;
  if (id && !/^[\w-]{11}$/.test(id)) return { error: 'That doesn’t look like a YouTube video link or ID.' };

  try {
    await client.createIfNotExists({ _id: 'siteSettings', _type: 'siteSettings' });
    let patch = client.patch('siteSettings').set({ isLive });
    const unset: string[] = [];
    if (liveTitle) patch = patch.set({ liveTitle }); else unset.push('liveTitle');
    if (id) patch = patch.set({ liveVideoId: id }); else unset.push('liveVideoId');
    if (unset.length) patch = patch.unset(unset);
    await patch.commit();
  } catch (err) {
    return { error: `Sanity didn’t accept the change: ${err instanceof Error ? err.message : 'unknown error'}` };
  }
  updateTag('sanity');
  revalidatePath('/', 'layout');
  // A line in the change history: who switched it, and when.
  if (admin.sb) await audit(admin.sb, admin.email, [{ action: 'changed', area: 'live', summary: isLive ? `Turned the live banner on${liveTitle ? ` (“${liveTitle}”)` : ''}` : 'Turned the live banner off' }]);
  return { ok: isLive ? 'The live banner is showing on every page.' : 'The live banner is off.', isLive };
}
