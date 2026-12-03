/**
 * Link that downloads a sermon MP3 instead of playing it in a new tab.
 * Cloudinary forces a download with the fl_attachment flag right after "/upload/". Other hosts
 * (e.g. the Internet Archive, where older sermons may move) are used as they are.
 */
export function audioDownloadUrl(audioUrl: string) {
  try {
    const u = new URL(audioUrl);
    if (u.hostname === 'res.cloudinary.com' && u.pathname.includes('/upload/') && !u.pathname.includes('/upload/fl_attachment')) {
      return audioUrl.replace('/upload/', '/upload/fl_attachment/');
    }
  } catch {
    /* not a full URL: leave it */
  }
  return audioUrl;
}

/** "22 MB", "1.5 MB" */
export const formatMb = (mb: number) => `${mb >= 10 ? Math.round(mb) : Math.round(mb * 10) / 10} MB`;
