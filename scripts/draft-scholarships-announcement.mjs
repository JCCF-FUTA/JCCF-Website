/**
 * npm run draft:scholarships            → dry run: prints the draft, saves nothing
 * npm run draft:scholarships -- --apply → saves it as a newsletter DRAFT in Newsletters (never sends)
 *
 * The announcement of /scholarships to every subscriber: what the page is, Dr B. M. Macaulay's starter list,
 * the safety line, and a big "Get them every Monday" button to /scholarships#subscribe. An executive reviews
 * it in Backoffice → Newsletters, sends a test, and sends it. Running it again doesn't make a second draft.
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY), from .env.local.
 */
import { createClient } from '@supabase/supabase-js';

const SUBJECT = 'New on jccffuta.org: scholarships and internships for FUTA students';
const PAGE = 'https://www.jccffuta.org/scholarships';
const t = (text, marks) => ({ type: 'text', text, ...(marks ? { marks } : {}) });
const p = (...content) => ({ type: 'paragraph', content });
const h = (text) => ({ type: 'heading', attrs: { level: 2 }, content: [t(text)] });
const link = (text, href) => t(text, [{ type: 'link', attrs: { href } }]);

export const DOC = {
  type: 'doc',
  content: [
    p(t('There’s a new page on the JCCF FUTA website: '), link('Scholarships and internships for FUTA students', PAGE), t('.')),
    p(t('The executives keep it up to date with scholarships, internships, fellowships and grants that FUTA students can apply for. Each one shows who can apply, the minimum CGPA, the amount and the deadline, and links you straight to the sponsor’s own website to apply.')),
    p(t('You can filter by your level and your course, and see what closes in the next 30 days. A section called “Usually opens soon” lists the big national scholarships that come back every year, so you can get your documents ready before they open.')),
    h('A starter list'),
    p(t('The page also offers Dr B. M. Macaulay’s list of 20 national undergraduate scholarships as a PDF: who can apply, when they usually open and what they pay. Our thanks to him for it.')),
    h('Stay safe'),
    p(t('Genuine scholarships never ask you to pay to apply. Always apply on the sponsor’s own website. Never share your password.', [{ type: 'bold' }])),
    p(t('Want them in your inbox? Every Monday morning we’ll send what’s new and what closes soon. If there’s nothing new, we won’t email.')),
    { type: 'emailButton', attrs: { label: 'Get them every Monday', url: `${PAGE}#subscribe` } },
    p(t('Please share this with your coursemates.')),
  ],
};

const apply = process.argv.includes('--apply');
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (process.argv[1]?.endsWith('draft-scholarships-announcement.mjs')) {
  console.log(`[draft] Subject: ${SUBJECT}`);
  for (const n of DOC.content) console.log(`  ${n.type === 'heading' ? '## ' : n.type === 'emailButton' ? '[button] ' : ''}${n.type === 'emailButton' ? `${n.attrs.label} → ${n.attrs.url}` : n.content.map((x) => x.text).join('')}`);
  if (!apply) { console.log('[draft] Dry run: nothing saved. Run again with --apply to save it as a draft (it is never sent by this script).'); process.exit(0); }
  if (!url || !key) { console.error('[draft] Missing NEXT_PUBLIC_SUPABASE_URL or the Supabase secret key.'); process.exit(1); }
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data: have } = await db.from('campaigns').select('id, status').eq('subject', SUBJECT).limit(1);
  if (have?.length) { console.log(`[draft] Already there (status: ${have[0].status}); nothing changed.`); process.exit(0); }
  const { data, error } = await db.from('campaigns').insert({
    template: 'newsletter', subject: SUBJECT, preheader: 'Scholarships, internships and grants for FUTA students, checked by the executives. New ones every Monday.',
    content: { doc: DOC }, audience: { subscribers: true, presidents: false, contactLists: [], lists: [], emails: [] }, status: 'draft', created_by: 'npm run draft:scholarships',
  }).select('id').single();
  if (error) { console.error(`[draft] Not saved: ${error.message}`); process.exit(1); }
  console.log(`[draft] Saved as a draft: /backoffice/newsletters/${data.id}. Review, send a test, then send it yourself.`);
}
