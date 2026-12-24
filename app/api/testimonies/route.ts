import { tooManyTries } from '@/lib/ip-limit';
import { fail, readJson, storeSubmission } from '@/lib/api';
import { getPastProgrammes } from '@/lib/data';
import { executiveAccounts } from '@/lib/email';
import { sendNotification } from '@/lib/notify';
import { SITE } from '@/lib/site';
import { ANONYMOUS_NAME, checkTestimony, readTestimony } from '@/lib/testimonies';
import { renderActiveEmail } from '@/lib/email-templates/render-server';
import { escapeEmailHtml } from '@/lib/email-templates/variables';

/**
 * "Share your testimony" (/testimonies). Turnstile, the per-connection limit and the save are the shared
 * public-form steps (lib/api.ts). New testimonies wait as "pending" until an executive approves them.
 * The executives are told by email with the name (or "Anonymous") and the programme only: never the
 * testimony itself or the contact details.
 */
export async function POST(req: Request) {
  const limited = await tooManyTries(req, 'testimonies');
  if (limited) return limited;
  const body = await readJson(req);
  if (!body) return fail('We couldn’t read that. Refresh the page and try again.');
  const past = await getPastProgrammes(Date.now()).catch(() => []);
  const programmes = new Map(past.map((p) => [p.slug, p.title]));
  const { fields, row } = checkTestimony(readTestimony(body), programmes);
  if (!row) return fail('A few things need fixing. Check the boxes marked in red.', 400, fields);
  return storeSubmission(req, body.token, 'testimonies', row, {
    saved: async () => {
      const who = row.is_anonymous ? 'Anonymous' : row.name!;
      const where = row.programme_title ?? row.programme_other ?? 'no programme given';
      const template = await renderActiveEmail('testimony_received', {
        subject: `New testimony from ${row.is_anonymous ? 'someone anonymous' : who}`,
        text: `A new testimony is waiting for approval.\n\nFrom: ${row.is_anonymous ? `${ANONYMOUS_NAME} (asked to stay anonymous)` : who}\nProgramme: ${where}\n\nRead it, fix any typos and approve it: ${SITE.url}/backoffice/testimonies\n`,
      }, { first_name: row.is_anonymous ? 'someone anonymous' : who });
      const reviewLink = `${SITE.url}/backoffice/testimonies`;
      await sendNotification({
        kind: 'alert:testimony', to: (await executiveAccounts()).valid,
        subject: template.subject,
        text: `${template.text}\n\nProgramme: ${where}\n\nRead it in the back office: ${reviewLink}\n`,
        html: `${template.html}<p>Programme: ${escapeEmailHtml(where)}</p><p><a href="${escapeEmailHtml(reviewLink)}">Read it in the back office</a></p>`,
      });
    },
  });
}
