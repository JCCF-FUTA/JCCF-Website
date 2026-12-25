'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { restoreAutomaticVersion } from '@/app/backoffice/settings/emails/actions';

export function AutomaticVersions({ templateKey, rows }: { templateKey: string; rows: { version: number; created_at: string; updated_by: string | null }[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState('');
  return <section className="rounded-bo-xl border border-bo-line bg-bo-surface p-5 medium:p-6">
    <h2 className="text-bo-title font-semibold">Version history</h2>
    {!rows.length ? <p className="mt-2 text-bo-body text-bo-ink-muted">No saved versions yet.</p> : <ul className="mt-3 divide-y divide-bo-line">{rows.map((row) => <li key={row.version} className="flex flex-wrap items-center justify-between gap-3 py-3">
      <span className="text-bo-body">Version {row.version} · {new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(row.created_at))}{row.updated_by ? ` · ${row.updated_by}` : ''}</span>
      <button type="button" disabled={pending} onClick={() => startTransition(async () => { const result = await restoreAutomaticVersion(templateKey, row.version); setMessage(result.ok ? `Restored version ${row.version}.` : result.error); if (result.ok) router.refresh(); })} className="min-h-11 rounded-bo-pill border border-bo-line px-4 text-bo-nav font-semibold disabled:opacity-50">{pending ? 'Restoring…' : 'Restore'}</button>
    </li>)}</ul>}
    {message && <p role="status" className="mt-2 text-bo-body text-bo-ink-muted">{message}</p>}
  </section>;
}
