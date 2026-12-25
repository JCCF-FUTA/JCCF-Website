'use client';

import { useState } from 'react';
import { AdminButton } from '../ui';
import { ConfirmButton } from '../ConfirmButton';
import { skipMessage } from './actions';
import type { Kind } from '@/lib/automations/config';

export type QueueRow = { id: number; kind: Kind; ref: string; due_date: string; send_at: string; title: string | null; status: string };

export function QueueList({ rows, label, timeOf, shortDay }: { rows: QueueRow[]; label: (row: QueueRow) => string; timeOf: (value: string) => string; shortDay: (value: string) => string }) {
  const [limit, setLimit] = useState(10);
  const planned = rows.filter((row) => row.status !== 'skipped').sort((a, b) => `${a.due_date}T${a.send_at}`.localeCompare(`${b.due_date}T${b.send_at}`));
  return <div className="overflow-hidden rounded-bo-md border border-bo-line bg-bo-surface">
    <ul className="divide-y divide-bo-line">
      {planned.slice(0, limit).map((row) => {
        const editorKey = row.kind === 'holiday'
          ? row.ref.startsWith('boxing-day-') ? 'holiday_boxingday' : row.ref.startsWith('christmas-') ? 'holiday_christmas' : 'holiday_newyear'
          : row.kind === 'new_year' ? 'holiday_newyear' : row.kind === 'birthday' ? 'birthday_greeting' : '';
        return <li key={row.id} className="grid min-h-11 gap-2 px-3 py-2 medium:grid-cols-[10rem_minmax(0,1fr)_auto] medium:items-center">
          <time className="text-bo-small font-semibold tabular-nums">{shortDay(row.due_date)} · {timeOf(`${row.due_date}T${row.send_at}:00+01:00`)}</time>
          <span className="text-bo-body-strong font-semibold">{label(row)}{row.kind === 'holiday' ? ' · 7:00 AM Lagos' : ''}</span>
          <span className="flex flex-wrap items-center gap-1">
            <AdminButton href={`/backoffice/automations/preview/${row.id}`} variant="text" icon="visibility">Preview</AdminButton>
            {editorKey && <AdminButton href={`/backoffice/messages/automatic/${editorKey}`} variant="text" icon="edit">Edit</AdminButton>}
            {row.kind !== 'custom' && <form action={skipMessage}><input type="hidden" name="id" value={row.id}/><ConfirmButton question="Don’t send this one?" icon="cancel">Skip</ConfirmButton></form>}
          </span>
        </li>;
      })}
    </ul>
    {planned.length > limit && <button type="button" onClick={() => setLimit((n) => n + 10)} className="m-3 inline-flex h-11 items-center rounded-bo-pill border border-bo-line px-4 text-bo-nav font-semibold">Load more</button>}
  </div>;
}
