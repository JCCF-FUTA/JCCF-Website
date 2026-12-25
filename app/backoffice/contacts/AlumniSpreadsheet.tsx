'use client';

import { useMemo, useState, useTransition } from 'react';
import type { Member } from '@/lib/lists/data';
import { updateContactDetails } from './actions';
import { FellowshipPicker } from './FellowshipPicker';

const field = 'min-h-11 w-full rounded-bo-md border border-bo-line-strong bg-bo-surface-muted px-3 py-2 text-bo-body text-bo-ink';

export function AlumniSpreadsheet({ members, fellowships }: { members: Member[]; fellowships: { id: string; name: string }[] }) {
  const positions = useMemo(() => {
    const names = [...new Set(members.map((m) => m.position?.trim()).filter((v): v is string => !!v))];
    const fixed = ['President', 'Vice President', 'General Secretary'];
    const fixedSet = new Set(fixed);
    return [...fixed.filter((p) => names.includes(p)), ...names.filter((p) => !fixedSet.has(p)).sort((a, b) => a.localeCompare(b))];
  }, [members]);

  const [query, setQuery] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = (member: Member, key: 'name' | 'email' | 'phone' | 'fellowship' | 'birthday_day' | 'birthday_month' | 'position', value: string) => {
    setError(null);
    if (key === 'email' && value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
      setError(`Invalid email for ${member.name}.`);
      return;
    }
    if (key === 'phone' && value.trim() && !/^\+?[0-9][0-9 ()-]{5,39}$/.test(value.trim())) {
      setError(`Invalid phone for ${member.name}.`);
      return;
    }
    if (key === 'birthday_day' && value && (!/^\d{1,2}$/.test(value) || Number(value) < 1 || Number(value) > 31)) {
      setError(`Invalid birthday day for ${member.name}.`);
      return;
    }
    if (key === 'birthday_month' && value && (!/^\d{1,2}$/.test(value) || Number(value) < 1 || Number(value) > 12)) {
      setError(`Invalid birthday month for ${member.name}.`);
      return;
    }
    setSaving(`${member.id}:${key}`);
    startTransition(async () => {
      const birthday = key.startsWith('birthday') ? {
        birthday_day: key === 'birthday_day' ? value : member.birthdayDay ? String(member.birthdayDay) : '',
        birthday_month: key === 'birthday_month' ? value : member.birthdayMonth ? String(member.birthdayMonth) : '',
      } : {};
      const result = await updateContactDetails(member.contactId, {
        full_name: key === 'name' ? value : member.name,
        email: key === 'email' ? value : member.email ?? '',
        phone: key === 'phone' ? value : member.phone ?? '',
        fellowship: key === 'fellowship' ? value : member.fellowship ?? undefined,
        ...birthday,
      });
      setSaving(null);
      if (!result.ok) setError(result.error ?? Object.values(result.fields ?? {}).join(' '));
    });
  };

  const editableProps = (member: Member, key: 'name' | 'email' | 'phone' | 'fellowship' | 'birthday_day' | 'birthday_month' | 'position') => ({
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        event.currentTarget.blur();
      } else if (event.key === 'Escape') {
        event.currentTarget.value = event.currentTarget.defaultValue;
        event.currentTarget.blur();
      }
    },
  });

  return <div className="flex flex-col gap-6">
    {(pending || saving) && <p role="status" className="text-bo-small text-bo-ink-muted">Saving…</p>}
    {error && <p role="alert" className="rounded-bo-sm bg-bo-danger-tint px-3 py-2 text-bo-small text-bo-danger">{error}</p>}
    {positions.map((position) => {
      const rows = members.filter((m) => m.position?.trim() === position);
      if (!rows.length) return null;
      return <section key={position} className="flex flex-col gap-3">
        <h2 className="text-bo-title font-semibold">{position} <span className="text-bo-small font-normal text-bo-ink-muted">({rows.length})</span></h2>
        <div className="hidden overflow-x-auto rounded-bo-md border border-bo-line bg-bo-surface medium:block">
          <table className="w-full min-w-[68rem] text-left text-bo-body">
            <thead className="bg-bo-surface-muted text-bo-small text-bo-ink-muted"><tr>{['Generation','Generation name','Full name','Email','Phone','Fellowship','Session','Birthday','Position'].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
            <tbody>{rows.map((m) => <tr key={m.id} className="border-t border-bo-line align-top">
              <td className="px-3 py-2 tabular-nums">{m.generation ?? '—'}</td>
              <td className="px-3 py-2">{m.generationName ?? '—'}</td>
              <td className="px-3 py-2"><input aria-label={`Full name for ${m.name}`} defaultValue={m.name} className={field} {...editableProps(m, 'name')} onBlur={(e) => save(m, 'name', e.target.value)} /></td>
              <td className="px-3 py-2"><input aria-label={`Email for ${m.name}`} type="email" defaultValue={m.email ?? ''} className={field} {...editableProps(m, 'email')} onBlur={(e) => save(m, 'email', e.target.value)} /></td>
              <td className="px-3 py-2"><input aria-label={`Phone for ${m.name}`} type="tel" defaultValue={m.phone ?? ''} className={field} {...editableProps(m, 'phone')} onBlur={(e) => save(m, 'phone', e.target.value)} /></td>
              <td className="min-w-56 px-3 py-2"><FellowshipPicker value={m.fellowship ?? ''} options={fellowships} onChange={(value) => { setQuery((q) => ({ ...q, [m.id]: value })); void save(m, 'fellowship', value); }} /></td>
              <td className="px-3 py-2">{m.session ?? '—'}</td>
              <td className="px-3 py-2 whitespace-nowrap"><input aria-label={`Birthday day for ${m.name}`} type="number" min="1" max="31" defaultValue={m.birthdayDay ?? ''} className="min-h-11 w-16 rounded-bo-md border border-bo-line-strong bg-bo-surface-muted px-2 text-bo-body" {...editableProps(m, 'birthday_day')} onBlur={(e) => save(m, 'birthday_day', e.target.value)} /><span> / </span><input aria-label={`Birthday month for ${m.name}`} type="number" min="1" max="12" defaultValue={m.birthdayMonth ?? ''} className="min-h-11 w-16 rounded-bo-md border border-bo-line-strong bg-bo-surface-muted px-2 text-bo-body" {...editableProps(m, 'birthday_month')} onBlur={(e) => save(m, 'birthday_month', e.target.value)} /></td>
              <td className="px-3 py-2"><input aria-label={`Position for ${m.name}`} defaultValue={m.position ?? position} className={field} {...editableProps(m, 'position')} onBlur={(e) => save(m, 'position', e.target.value)} /></td>
            </tr>)}</tbody>
          </table>
        </div>
        <ul className="flex flex-col gap-3 medium:hidden">{rows.map((m) => <li key={m.id} className="flex flex-col gap-3 rounded-bo-md border border-bo-line bg-bo-surface p-4">
          <strong>{m.name}</strong>
          <label className="flex flex-col gap-1 text-bo-small font-semibold">Email<input type="email" defaultValue={m.email ?? ''} className={field} onBlur={(e) => save(m, 'email', e.target.value)} /></label>
          <label className="flex flex-col gap-1 text-bo-small font-semibold">Phone<input type="tel" defaultValue={m.phone ?? ''} className={field} onBlur={(e) => save(m, 'phone', e.target.value)} /></label>
          <FellowshipPicker value={m.fellowship ?? ''} options={fellowships} onChange={(value) => setQuery((q) => ({ ...q, [m.id]: value }))} />
          <p className="text-bo-small text-bo-ink-muted">Generation {m.generation ?? '—'} · {m.generationName ?? 'No generation name'} · Session {m.session ?? '—'} · Birthday {m.birthdayDay ?? '—'}/{m.birthdayMonth ?? '—'}</p>
        </li>)}</ul>
      </section>;
    })}
  </div>;
}
