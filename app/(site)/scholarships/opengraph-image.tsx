import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const alt = 'Scholarships and internships for FUTA students, from JCCF FUTA';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** Share image for /scholarships (WhatsApp, X, Instagram link previews), in the site's default style. */
export default async function OgImage() {
  const logo = await readFile(path.join(process.cwd(), 'public/brand/jccf-logo.png'));
  const src = `data:image/png;base64,${logo.toString('base64')}`;
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#0a0a0a', color: '#fff', padding: 72, alignItems: 'center', gap: 56 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} width={220} height={220} alt="" />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, flex: 1 }}>
          <div style={{ fontSize: 30, color: '#b8b8b8', letterSpacing: 2, textTransform: 'uppercase' }}>JCCF FUTA</div>
          <div style={{ fontSize: 68, fontWeight: 800, lineHeight: 1.05, textTransform: 'uppercase' }}>Scholarships and internships for FUTA students</div>
          <div style={{ fontSize: 28, color: '#b8b8b8' }}>Checked by the executives · apply on the sponsor’s own site · new ones every Monday</div>
          <div style={{ display: 'flex', width: 120, height: 8, background: '#fa0404', borderRadius: 8 }} />
        </div>
      </div>
    ),
    size,
  );
}
