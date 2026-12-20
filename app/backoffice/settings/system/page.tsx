import Link from 'next/link';
import { integrations } from '@/lib/integrations';
import { requireAdmin } from '../../guard';
import { PageTitle, Panel, StatusPill } from '../../ui';

export const dynamic = 'force-dynamic';

/**
 * Settings → System (admins only, checked on the server): which services are connected, what each key
 * is for, and how sending is set up. Only whether a key is set is shown: never its value.
 */
export default async function SystemPage() {
  await requireAdmin();
  const set = (k: string) => Boolean(process.env[k]);
  const services = [
    { name: 'Supabase', what: 'Forms, subscribers, the back office sign-in', on: integrations.supabaseAuth && integrations.supabase },
    { name: 'Sanity', what: 'Programmes, sermons, blog, fellowships', on: integrations.sanity },
    { name: 'Sanity write token', what: 'Saving content from the back office', on: integrations.sanityWrite },
    { name: 'Resend', what: 'Alerts to executives, “you’re subscribed” emails', on: integrations.resend },
    { name: 'Brevo', what: 'Delivers newsletters and automatic emails', on: integrations.brevo },
    { name: 'Brevo webhook', what: 'Delivered, viewed and clicked numbers', on: integrations.brevoWebhook },
    { name: 'Cloudinary', what: 'Photos in messages, sermon audio', on: integrations.cloudinaryUpload },
    { name: 'Turnstile', what: 'Spam check on every public form', on: integrations.turnstile },
    { name: 'YouTube API', what: 'Latest videos, playlists, live check', on: integrations.youtubeApi },
    { name: 'Upstash Redis', what: 'Per-IP limit on the forms, shared by every server', on: set('UPSTASH_REDIS_REST_URL') && set('UPSTASH_REDIS_REST_TOKEN') },
    { name: 'Daily job secret', what: 'Lets Vercel run the 6 AM job (automatic emails, clean-up, opportunities)', on: set('CRON_SECRET') },
  ];
  const cap = Number(process.env.NEWSLETTER_DAILY_CAP) || 280;

  return (
    <div className="flex flex-col gap-6">
      <PageTitle title="System" intro="For admins. Keys go in Vercel → Settings → Environment variables; the README and SETUP.md explain each one." />
      <Panel id="services" title="Services">
        <ul className="grid gap-x-6 gap-y-3 medium:grid-cols-2">
          {services.map((s) => (
            <li key={s.name} className="flex min-h-12 items-center justify-between gap-3 border-b border-bo-line pb-3">
              <span><span className="font-semibold">{s.name}</span><span className="block text-bo-small text-bo-ink-muted">{s.what}</span></span>
              <StatusPill tone={s.on ? 'ok' : 'off'}>{s.on ? 'Connected' : 'Not set up'}</StatusPill>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel id="keys" title="Keys">
        <ul className="flex list-disc flex-col gap-2 pl-5 text-bo-body">
          <li>Secret keys never start with <code>NEXT_PUBLIC_</code>, and they’re never committed: the code is public.</li>
          <li>After changing a key in Vercel, redeploy so the site picks it up.</li>
          <li>Without Upstash, the per-IP form limit is counted on each server separately (README, “Rate limits”).</li>
        </ul>
      </Panel>
      <Panel id="sending" title="Sending">
        <dl className="grid gap-x-6 gap-y-2 text-bo-body medium:grid-cols-[14rem_1fr]">
          <dt className="text-bo-ink-muted">Emails a day</dt><dd className="tabular-nums">{cap} (tests included; Brevo’s free plan allows 300)</dd>
          <dt className="text-bo-ink-muted">Sender</dt><dd>{process.env.NEWSLETTER_FROM_NAME || 'JCCF FUTA'} &lt;{process.env.NEWSLETTER_FROM_EMAIL || 'info@jccffuta.org'}&gt;</dd>
          <dt className="text-bo-ink-muted">Automatic emails</dt><dd><Link href="/backoffice/automations" className="font-semibold text-bo-brand-strong">Messages → Automatic & sending</Link></dd>
        </dl>
      </Panel>
    </div>
  );
}
