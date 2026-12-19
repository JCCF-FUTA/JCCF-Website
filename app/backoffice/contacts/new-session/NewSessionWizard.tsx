'use client';

import Link from 'next/link';
import { useId, useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import type { NewSessionPlan } from '@/lib/lists/new-session';
import { checkNewSession, MAX_SPAN, ordinal, sessionLabel, type NewSessionInput, type SessionRow } from '@/lib/lists/sessions';
import { field } from '../Fields';
import { startSession } from '../list-actions';

const STEPS = ['Details', 'Check', 'Done'];
const primary = 'state-layer inline-flex h-11 items-center gap-1.5 rounded-full bg-primary px-5 text-label-lg font-semibold text-on-primary disabled:opacity-50';
const outlined = 'state-layer inline-flex h-11 items-center gap-1.5 rounded-full border border-outline-variant bg-surface px-5 text-label-lg font-semibold disabled:opacity-50';
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
const OFFLINE = 'That didn’t reach the server. Check your connection and try again.';

type Done = { title: string; label: string; past: number; copied: number; already: number; copyError?: string };

/** Details → Check (what will change, with counts) → Done. The session only changes on “Start”. */
export function NewSessionWizard({ plan, sessions }: { plan: NewSessionPlan; sessions: SessionRow[] }) {
  const ids = useId();
  const [step, setStep] = useState(0);
  const [number, setNumber] = useState(String(plan.suggested.number));
  const [start, setStart] = useState(String(plan.suggested.start));
  const [span, setSpan] = useState(plan.suggested.end - plan.suggested.start);
  const [name, setName] = useState('');
  const [theme, setTheme] = useState('');
  const [copy, setCopy] = useState(false);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState('');
  const [done, setDone] = useState<Done | null>(null);

  const startYear = Number.parseInt(start, 10);
  const input: NewSessionInput = { number: Number.parseInt(number, 10), start: startYear, end: startYear + span, name, theme, copy };
  const errors = checkNewSession(input, sessions);
  const label = Number.isInteger(startYear) ? sessionLabel(startYear, startYear + span) : '';
  const gen = Number.isInteger(input.number) ? `${ordinal(input.number)} generation` : 'new generation';
  const cur = plan.current;
  const totalPast = plan.becomingPast.reduce((n, l) => n + l.count, 0);
  const outgoing = plan.outgoing.hx + plan.outgoing.cop;
  const err = (k: string) => (shown ? errors[k] : undefined);

  function next() {
    setShown(true);
    if (!Object.keys(errors).length) setStep(1);
  }

  async function go() {
    setBusy(true);
    setServerError('');
    const r = await startSession(input).catch(() => null);
    setBusy(false);
    if (!r) return setServerError(OFFLINE);
    if (!r.ok) {
      if (Object.keys(r.errors).length) {
        setShown(true);
        setStep(0);
      }
      return setServerError(r.error ?? Object.values(r.errors)[0] ?? 'That couldn’t be saved.');
    }
    setDone({ title: `${ordinal(r.session.generation_number)} generation`, label: r.session.label, past: r.past, copied: r.copied, already: r.alreadyAlumni, copyError: r.copyError });
    setStep(2);
  }

  return (
    <div className="flex flex-col gap-6">
      <ol className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? 'step' : undefined} className={cn('flex items-center gap-2 text-label-lg font-semibold', i === step ? 'text-primary' : i < step ? 'text-on-surface' : 'text-on-surface-variant')}>
            <span className={cn('flex size-7 items-center justify-center rounded-full text-label-md', i < step ? 'bg-primary text-on-primary' : i === step ? 'border-2 border-primary' : 'border border-outline-variant')}>
              {i < step ? <Icon name="check" size={16} /> : i + 1}
            </span>
            {s}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <form className="flex flex-col gap-5 rounded-2xl border border-outline-variant bg-surface p-5 medium:p-6" noValidate onSubmit={(e) => { e.preventDefault(); next(); }}>
          <div className="flex flex-col gap-1">
            <h2 className="text-title-md font-semibold">1. The new generation</h2>
            <p className="text-body-md text-on-surface-variant">
              {cur ? <>The current session is <strong className="text-on-surface">{cur.label}</strong>, the {ordinal(cur.generation_number)} generation{cur.generation_name ? ` (${cur.generation_name})` : ''}. The next one is filled in for you; change it if it’s wrong.</> : 'There is no current session yet. The one you start here becomes the current one.'}
            </p>
          </div>

          <div className="grid gap-4 medium:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-label-lg font-semibold">Generation</span>
              <input type="text" inputMode="numeric" value={number} onChange={(e) => setNumber(e.target.value.replace(/\D/g, '').slice(0, 3))}
                aria-invalid={!!err('number')} aria-describedby={`${ids}-number`} className={field} />
              <span id={`${ids}-number`} className={cn('text-body-sm', err('number') ? 'text-error' : 'text-on-surface-variant')}>{err('number') ?? (Number.isInteger(input.number) ? `The ${ordinal(input.number)} generation.` : 'A number, like 30.')}</span>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-label-lg font-semibold">First year</span>
              <input type="text" inputMode="numeric" value={start} onChange={(e) => setStart(e.target.value.replace(/\D/g, '').slice(0, 4))}
                aria-invalid={!!err('start')} aria-describedby={`${ids}-start`} className={field} />
              <span id={`${ids}-start`} className={cn('text-body-sm', err('start') ? 'text-error' : 'text-on-surface-variant')}>{err('start') ?? 'The year the session starts, like 2027.'}</span>
            </label>
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-label-lg font-semibold">How long the session runs</legend>
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: MAX_SPAN }, (_, i) => i + 1).map((n) => (
                <label key={n} className={cn('flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3', span === n ? 'border-primary bg-primary-container/40' : 'border-outline-variant')}>
                  <input type="radio" name={`${ids}-span`} checked={span === n} onChange={() => setSpan(n)} className="size-5 accent-primary" />
                  <span>
                    <span className="font-semibold">{Number.isInteger(startYear) ? sessionLabel(startYear, startYear + n) : `${n} year${n === 1 ? '' : 's'}`}</span>
                    <span className="text-body-sm text-on-surface-variant"> · {n === 1 ? 'one year (usual)' : `${n} years, after a strike`}</span>
                  </span>
                </label>
              ))}
            </div>
            {err('end') && <span role="alert" className="text-body-sm text-error">{err('end')}</span>}
          </fieldset>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-lg font-semibold">Name of the generation <span className="font-normal text-on-surface-variant">(optional)</span></span>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="e.g. The Lord’s Watchmen" aria-invalid={!!err('name')} className={field} />
            {err('name') && <span role="alert" className="text-body-sm text-error">{err('name')}</span>}
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-label-lg font-semibold">Theme <span className="font-normal text-on-surface-variant">(optional)</span></span>
            <textarea value={theme} onChange={(e) => setTheme(e.target.value)} maxLength={300} rows={2} aria-invalid={!!err('theme')} className={field} />
            <span className="text-body-sm text-on-surface-variant">Shown on the Leadership page. You can add the name and theme later too.</span>
          </label>

          {serverError && <p role="alert" className="text-body-md text-error">{serverError}</p>}
          <button type="submit" className={cn(primary, 'self-start')}>Next: check what changes <Icon name="arrow_forward" size={20} /></button>
        </form>
      )}

      {step === 1 && (
        <section className="flex flex-col gap-5 rounded-2xl border border-outline-variant bg-surface p-5 medium:p-6">
          <div className="flex flex-col gap-1">
            <h2 className="text-title-md font-semibold">2. Check before starting</h2>
            <p className="text-body-lg"><strong>{gen}</strong>{name.trim() ? ` · ${name.trim()}` : ''} · {label}</p>
            {theme.trim() && <p className="text-body-md text-on-surface-variant">Theme: {theme.trim()}</p>}
          </div>

          <ul className="flex flex-col gap-3 text-body-lg">
            {cur ? (
              <li className="flex gap-3">
                <Icon name="history" size={24} className="shrink-0 text-on-surface-variant" />
                <span className="flex flex-col gap-1">
                  <span>Everyone on the {cur.label} lists becomes past{totalPast ? ` (${people(totalPast)})` : ''}.</span>
                  {totalPast > 0 && (
                    <span className="text-body-md text-on-surface-variant">
                      {plan.becomingPast.filter((l) => l.count).map((l) => `${l.name}: ${people(l.count)}`).join(' · ')}
                    </span>
                  )}
                </span>
              </li>
            ) : (
              <li className="flex gap-3"><Icon name="event" size={24} className="shrink-0 text-on-surface-variant" /><span>{label} becomes the current session.</span></li>
            )}
            <li className="flex gap-3"><Icon name="group_add" size={24} className="shrink-0 text-on-surface-variant" /><span>The new session starts with empty seats.</span></li>
            <li className="flex gap-3"><Icon name="language" size={24} className="shrink-0 text-on-surface-variant" /><span>The public Leadership page will show the new generation once you add them.</span></li>
            <li className="flex gap-3"><Icon name="check_circle" size={24} className="shrink-0 text-on-surface-variant" /><span>Nothing is deleted. Past entries stay on each list under {cur ? cur.label : 'their session'}.</span></li>
          </ul>

          {outgoing > 0 && cur && (
            <label className={cn('flex cursor-pointer gap-3 rounded-xl border p-3', copy ? 'border-primary bg-primary-container/40' : 'border-outline-variant')}>
              <input type="checkbox" checked={copy} onChange={(e) => setCopy(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-primary" />
              <span className="flex flex-col gap-0.5">
                <span className="font-semibold">Copy outgoing Household Executives and Presidents to Alumni with their positions</span>
                <span className="text-body-md text-on-surface-variant">
                  {[plan.outgoing.hx ? `${plan.outgoing.hx} Household ${plan.outgoing.hx === 1 ? 'Executive' : 'Executives'}` : '', plan.outgoing.cop ? `${plan.outgoing.cop} ${plan.outgoing.cop === 1 ? 'President' : 'Presidents'}` : ''].filter(Boolean).join(' and ')} from {cur.label}. Anyone already on Alumni with the same position and session is skipped.
                </span>
              </span>
            </label>
          )}

          {serverError && <p role="alert" className="text-body-md text-error">{serverError}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={outlined} disabled={busy} onClick={() => { setServerError(''); setStep(0); }}><Icon name="arrow_back" size={20} /> Back</button>
            <button type="button" className={primary} disabled={busy} onClick={() => void go()}>
              <Icon name={busy ? 'progress_activity' : 'check'} size={20} className={busy ? 'animate-spin' : undefined} />
              {`Start the ${gen} (${label})`}{copy && outgoing ? ` and copy ${people(outgoing)} to Alumni` : ''}
            </button>
          </div>
        </section>
      )}

      {step === 2 && done && (
        <section role="status" className="flex flex-col gap-4 rounded-2xl border border-outline-variant bg-surface p-5 medium:p-6">
          <p className="flex items-center gap-2 text-title-md font-semibold"><Icon name="check_circle" size={24} className="text-[#0b5a28]" /> The {done.title} ({done.label}) is now the current session.</p>
          <ul className="flex list-disc flex-col gap-1 pl-6 text-body-lg">
            {cur && <li>{people(done.past)} on the {cur.label} lists {done.past === 1 ? 'is' : 'are'} now past.</li>}
            {copy && !done.copyError && <li>Copied {people(done.copied)} to Alumni{done.already ? `; ${people(done.already)} already there` : ''}.</li>}
          </ul>
          {done.copyError && (
            <p role="alert" className="text-body-md text-error">
              Copying to Alumni didn’t work ({done.copyError}). The new session has started. To copy them, open Household Executives or Committee of Presidents, show {cur?.label}, tick the people and choose Copy to Alumni.
            </p>
          )}
          <p className="text-body-lg">Next, add the new generation:</p>
          <div className="flex flex-wrap gap-2">
            <Link href="/backoffice/contacts/household-executives" className={primary}><Icon name="person_add" size={20} /> Household Executives</Link>
            <Link href="/backoffice/contacts/committee-of-presidents" className={outlined}>Committee of Presidents</Link>
            <Link href="/backoffice/contacts" className={outlined}>All lists</Link>
            <Link href="/backoffice/settings/new-generation" className={outlined}>Back to the checklist</Link>
          </div>
        </section>
      )}
    </div>
  );
}
