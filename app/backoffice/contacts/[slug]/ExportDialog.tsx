'use client';

import { useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import { field } from '../Fields';
import { closeModal, Modal } from '../Modal';
import type { ScreenOptions } from './shared';

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date());
const slugPart = (s: string) => s.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');

function Choice({ name, value, checked, onChange, title, hint }: { name: string; value: string; checked: boolean; onChange: () => void; title: string; hint?: string }) {
  return (
    <label className={cn('flex cursor-pointer gap-3 rounded-xl border p-3', checked ? 'border-primary bg-primary-container/40' : 'border-outline-variant')}>
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} className="mt-0.5 size-5 shrink-0 accent-primary" />
      <span className="flex flex-col">
        <span className="text-body-lg font-semibold">{title}</span>
        {hint && <span className="text-body-md text-on-surface-variant">{hint}</span>}
      </span>
    </label>
  );
}

/**
 * The Household Executives export: one office, all offices (a sheet each) or by generation; all sessions or a
 * range; contact details only when ticked. The file is made on the server, never includes anyone in Recently
 * deleted, and goes in the change history.
 */
export function ExportDialog({ o, onClose }: { o: ScreenOptions; onClose: () => void }) {
  const [what, setWhat] = useState<'office' | 'all-offices' | 'by-generation'>('all-offices');
  const [office, setOffice] = useState(o.offices[0]?.id ?? '');
  const [range, setRange] = useState<'all' | 'range'>('all');
  const gens = o.sessions.map((s) => s.generation);
  const [from, setFrom] = useState(String(Math.min(...gens, 1)));
  const [to, setTo] = useState(String(Math.max(...gens, 1)));
  const [contact, setContact] = useState(false);
  const [format, setFormat] = useState<'xlsx' | 'csv'>('xlsx');

  const name = what === 'office' ? slugPart(o.offices.find((x) => x.id === office)?.label ?? 'Office') : what === 'all-offices' ? 'All-Offices' : 'By-Generation';
  const filename = `JCCF-Household-${name}-${today()}.${format}`;

  return (
    <Modal title="Export Household Executives" onClose={onClose} wide>
      <form method="get" action="/backoffice/contacts/export/household" className="flex flex-col gap-5"
        onSubmit={(e) => { const el = e.currentTarget; setTimeout(() => closeModal(el), 300); }}>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-title-sm font-semibold">What to export</legend>
          <Choice name="what" value="office" checked={what === 'office'} onChange={() => setWhat('office')} title="One office" hint="Everyone who has held it, newest first." />
          {what === 'office' && (
            <label className="ml-8 flex max-w-sm flex-col gap-1 text-label-lg font-semibold">
              Office
              <select name="office" value={office} onChange={(e) => setOffice(e.target.value)} className={field}>
                {o.offices.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select>
            </label>
          )}
          <Choice name="what" value="all-offices" checked={what === 'all-offices'} onChange={() => setWhat('all-offices')} title="All offices" hint="One sheet per office, in office order." />
          <Choice name="what" value="by-generation" checked={what === 'by-generation'} onChange={() => setWhat('by-generation')} title="By generation" hint="One sheet per generation, newest first." />
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-title-sm font-semibold">Sessions</legend>
          <Choice name="sessions" value="all" checked={range === 'all'} onChange={() => setRange('all')} title="All sessions" />
          <Choice name="sessions" value="range" checked={range === 'range'} onChange={() => setRange('range')} title="A range of generations" />
          {range === 'range' && (
            <div className="ml-8 grid max-w-sm grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-label-lg font-semibold">
                From
                <select name="from" value={from} onChange={(e) => setFrom(e.target.value)} className={field}>
                  {[...o.sessions].reverse().map((s) => <option key={s.id} value={s.generation}>{s.generation} · {s.label}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-label-lg font-semibold">
                To
                <select name="to" value={to} onChange={(e) => setTo(e.target.value)} className={field}>
                  {o.sessions.map((s) => <option key={s.id} value={s.generation}>{s.generation} · {s.label}</option>)}
                </select>
              </label>
            </div>
          )}
        </fieldset>

        <label className="flex cursor-pointer gap-3 rounded-xl border border-outline-variant p-3">
          <input type="checkbox" name="contact" value="1" checked={contact} onChange={(e) => setContact(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-primary" />
          <span className="flex flex-col">
            <span className="text-body-lg font-semibold">Include email, phone and birthday</span>
            <span className="text-body-md text-on-surface-variant">
              {contact ? 'The file will hold people’s contact details. Keep it private and delete it when you’re done.' : 'Without this, the file has only generation, session, office, full name and fellowship.'}
            </span>
          </span>
        </label>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-title-sm font-semibold">File type</legend>
          <div className="grid gap-2 medium:grid-cols-2">
            <Choice name="format" value="xlsx" checked={format === 'xlsx'} onChange={() => setFormat('xlsx')} title="Excel (.xlsx)" hint={what === 'office' ? undefined : 'Separate sheets.'} />
            <Choice name="format" value="csv" checked={format === 'csv'} onChange={() => setFormat('csv')} title="CSV" hint="One file, with office and generation columns." />
          </div>
        </fieldset>

        <p className="text-body-md text-on-surface-variant">
          You’ll get <span className="font-semibold text-on-surface break-all">{filename}</span>. People in Recently deleted are never included. The export is noted in the change history.
        </p>
        <div className="flex flex-wrap gap-2">
          <button className="state-layer inline-flex h-11 items-center gap-1.5 rounded-full bg-primary px-5 text-label-lg font-semibold text-on-primary">
            <Icon name="download" size={20} /> Download
          </button>
          <button type="button" onClick={(e) => closeModal(e.currentTarget)} className="state-layer inline-flex h-11 items-center rounded-full px-5 text-label-lg font-semibold text-primary">Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
