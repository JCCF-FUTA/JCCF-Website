import Link from 'next/link';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import { loadHandover } from '@/lib/handover/data';
import { progressLine, STEPS } from '@/lib/handover/steps';
import { ConfirmButton } from '../../ConfirmButton';
import { Field, fieldClass } from '../../form-kit';
import { requireExecutive } from '../../guard';
import { AdminButton, Notice, PageTitle } from '../../ui';
import { addExecutive, markStep, removeAccess, restoreAccess, setExecutiveAdmin, undoStep } from './actions';

export const dynamic = 'force-dynamic';

const day = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));

type Exec = { email: string; name: string | null; label: string | null; is_admin: boolean; is_super_admin?: boolean; removed_at: string | null };

/** Settings → New generation: eight steps to hand over, each recorded with who did it and when. */
export default async function NewGenerationPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireExecutive();
  const { sb, isAdmin, isSuperAdmin } = admin;
  const sp = await searchParams;
  const h = sb ? await loadHandover(sb) : null;
  const done = h?.done ?? new Map();
  const count = STEPS.filter((s) => done.has(s.key)).length;
  const execRes = sb && isAdmin ? await sb.from('executives').select('email, name, label, is_admin, is_super_admin, removed_at').order('email') : null;
  const execs = (execRes?.data ?? []) as Exec[];
  const me = admin.email.toLowerCase();

  return (
    <div className="flex flex-col gap-6">
      <PageTitle title="New generation" intro={<>Hand the back office and the lists to the next generation, one step at a time. Each step records who did it and when{h?.session ? <>, for the <strong className="font-semibold text-bo-ink">{h.session.label}</strong> handover</> : ''}.</>} />
      {!sb && <Notice tone="warn" title="Supabase isn’t connected">The checklist is kept in the database.</Notice>}
      {h && !h.ready && <Notice tone="warn" title="The checklist isn’t set up yet">Run <code>supabase/migrations/0019_soft_delete_admins_handover.sql</code> in the Supabase SQL editor.</Notice>}
      {sp.error && <Notice tone="warn" title="That didn’t work">{sp.error}</Notice>}
      {sp.removed && <Notice title="Access removed">{sp.removed === '1' ? 'One account' : `${sp.removed} accounts`} can no longer sign in to the back office. Give access back from the list below if that was a mistake.</Notice>}

      <section aria-label="Progress" className="flex flex-col gap-2">
        <p className="text-bo-title font-semibold tabular-nums">{progressLine(count)}</p>
        <div className="h-2 overflow-hidden rounded-bo-pill bg-bo-surface-muted" role="progressbar" aria-valuemin={0} aria-valuemax={STEPS.length} aria-valuenow={count} aria-label={progressLine(count)}>
          <div className="h-full rounded-bo-pill bg-bo-ink" style={{ width: `${(count / STEPS.length) * 100}%` }} />
        </div>
      </section>

      <ol className="flex flex-col gap-3">
        {STEPS.map((s, i) => {
          const row = done.get(s.key);
          return (
            <li key={s.key} className="flex gap-4 rounded-bo-xl border border-bo-line bg-bo-surface p-4 medium:p-5">
              <span className={cn('grid size-8 shrink-0 place-items-center rounded-bo-pill text-bo-nav font-semibold tabular-nums', row ? 'bg-bo-success-tint text-bo-success' : 'bg-bo-surface-muted text-bo-ink-muted')} aria-hidden>
                {row ? <Icon name="check" size={20} /> : i + 1}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex flex-col gap-0.5">
                  <h2 className="text-bo-title font-semibold">{s.title}<span className="sr-only">{row ? ' (done)' : ''}</span></h2>
                  <p className="text-bo-body text-bo-ink-muted">{s.what}</p>
                </div>
                {row ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <p className="text-bo-body">Done by {row.done_by_name ?? 'an executive'} · {day(row.done_at)}{row.note ? <> · <span className="font-semibold">{row.note}</span></> : null}</p>
                    {isAdmin && (
                      <form action={undoStep}>
                        <input type="hidden" name="id" value={row.id} />
                        <ConfirmButton question={`Undo “${s.title}”? It goes back to not done; History keeps both.`} icon="undo">Undo</ConfirmButton>
                      </form>
                    )}
                  </div>
                ) : s.key === 'session-name' ? (
                  <form action={markStep} className="flex flex-col gap-3 medium:flex-row medium:items-end">
                    <input type="hidden" name="step" value={s.key} />
                    <Field label="Session and generation" hint="Typed by hand, as the Household writes it.">
                      <input name="note" required maxLength={120} placeholder="2027/2028 · 30th generation" className={fieldClass} disabled={!h?.ready} />
                    </Field>
                    <AdminButton icon="check" disabled={!h?.ready} className="h-12">Confirm</AdminButton>
                  </form>
                ) : s.key === 'remove-access' ? (
                  isAdmin ? (
                    <AccessList execs={execs} me={me} ready={!!h?.ready && !execRes?.error} canManage={isSuperAdmin} error={execRes?.error?.message} />
                  ) : <p className="text-bo-body text-bo-ink-muted">Only an admin can do this step.</p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {s.href && <AdminButton href={s.href} variant="outlined" icon="arrow_forward" className="h-12">{s.linkLabel}</AdminButton>}
                    <form action={markStep}>
                      <input type="hidden" name="step" value={s.key} />
                      <AdminButton icon="check" variant="text" disabled={!h?.ready} className="h-12">Mark done</AdminButton>
                    </form>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="text-bo-small text-bo-ink-muted">Every step done or undone is also in <Link href="/backoffice/settings/history" className="font-semibold text-bo-brand-strong">History</Link>.</p>
    </div>
  );
}

function AccessList({ execs, me, ready, canManage, error }: { execs: Exec[]; me: string; ready: boolean; canManage: boolean; error?: string }) {
  if (error) return <p className="text-bo-body text-bo-danger">The access list couldn’t be read ({error}). Run migration 0019.</p>;
  const active = execs.filter((e) => !e.removed_at);
  const removed = execs.filter((e) => e.removed_at);
  return (
    <div className="flex flex-col gap-4">
      <form action={removeAccess} className="flex flex-col gap-3">
        <fieldset className="flex flex-col">
          <legend className="mb-1 text-bo-nav font-semibold">Who can sign in now</legend>
          {active.map((e) => {
            const self = e.email.toLowerCase() === me;
            return (
              <label key={e.email} className={cn('flex min-h-12 items-center gap-3 text-bo-body', self && 'text-bo-ink-muted')}>
                <input type="checkbox" name="email" value={e.email} disabled={self || !ready || !canManage || e.is_super_admin} className="size-5 shrink-0 accent-bo-brand" />
                <span className="min-w-0 flex-1 break-all">{e.name ?? e.label ?? e.email}{(e.name || e.label) && <span className="block text-bo-small text-bo-ink-muted">{e.email}</span>}</span>
                {e.is_super_admin && <span title="Protected in the database: this account cannot be removed or demoted." className="text-bo-caption font-semibold text-bo-brand-strong">Super admin</span>}
                {!e.is_super_admin && e.is_admin && <span className="text-bo-caption font-semibold text-bo-ink-muted">Admin</span>}
                {self && <span className="text-bo-caption text-bo-ink-muted">You</span>}
              </label>
            );
          })}
        </fieldset>
        <ConfirmButton question="Remove back office access for the ticked accounts? They can’t sign in until an admin gives access back." icon="person_remove" variant="danger" className="self-start" disabled={!canManage || !ready}>Remove access</ConfirmButton>
      </form>
      {canManage && <ul className="flex flex-col gap-1" aria-label="Administrator access">
        {active.filter((e) => !e.is_super_admin).map((e) => <li key={`admin-${e.email}`} className="flex min-h-11 items-center gap-3 text-bo-small">
          <span className="min-w-0 flex-1 truncate">{e.name ?? e.label ?? e.email}</span>
          <span className="text-bo-ink-muted">{e.is_admin ? 'Admin' : 'Executive'}</span>
          <form action={setExecutiveAdmin}><input type="hidden" name="email" value={e.email} /><input type="hidden" name="is_admin" value={String(!e.is_admin)} /><AdminButton variant="text" disabled={!ready}>{e.is_admin ? 'Remove admin' : 'Make admin'}</AdminButton></form>
        </li>)}
      </ul>}
      {removed.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-bo-nav font-semibold">Access removed</p>
          <ul className="flex flex-col">
            {removed.map((e) => (
              <li key={e.email} className="flex min-h-12 items-center gap-3 text-bo-body">
                <span className="min-w-0 flex-1 break-all text-bo-ink-muted">{e.name ?? e.label ?? e.email} · {day(e.removed_at!)}</span>
                <form action={restoreAccess}><input type="hidden" name="email" value={e.email} /><AdminButton variant="text" icon="undo" className="h-12" disabled={!canManage || !ready}>Give access back</AdminButton></form>
              </li>
            ))}
          </ul>
        </div>
      )}
      {canManage ? <form action={addExecutive} className="flex flex-col gap-3 rounded-bo-lg bg-bo-surface-muted p-4">
        <p className="text-bo-nav font-semibold">Add an executive</p>
        <div className="grid gap-3 medium:grid-cols-2"><Field label="Google account email"><input name="email" type="email" autoComplete="email" required className={fieldClass} /></Field><Field label="Name (optional)"><input name="name" maxLength={120} className={fieldClass} /></Field></div>
        <label className="flex min-h-11 items-center gap-3 text-bo-body"><input type="checkbox" name="is_admin" className="size-5 accent-bo-brand" /> Give admin access</label>
        <AdminButton icon="person_add" className="self-start" disabled={!ready}>Add executive</AdminButton>
      </form> : <p className="text-bo-small text-bo-ink-muted">Only the super admin can add or remove access, or change administrator status.</p>}
    </div>
  );
}
