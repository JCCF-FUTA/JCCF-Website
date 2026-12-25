'use client';

import { useMemo, useState } from 'react';

export type FellowshipOption = { id: string; name: string };

export function titleCaseName(raw: string) {
  const s = raw.trim().replace(/\s+/g, ' ');
  return s.toLocaleLowerCase('en-NG').replace(/(^|\s|-|’|')([a-z])/g, (_, prefix: string, letter: string) => prefix + letter.toLocaleUpperCase('en-NG'));
}

export function FellowshipPicker({ value, options, onChange, label = 'Fellowship', disabled = false }: { value: string; options: FellowshipOption[]; onChange: (value: string) => void; label?: string; disabled?: boolean }) {
  const [query, setQuery] = useState(value);
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return options.filter((option) => !needle || option.name.toLowerCase().includes(needle)).slice(0, 20);
  }, [options, query]);
  const exact = options.find((option) => option.name.localeCompare(query.trim(), undefined, { sensitivity: 'base' }) === 0);
  return <label className="flex flex-col gap-1.5">
    <span className="text-bo-nav font-semibold">{label}</span>
    <input value={query} onChange={(e) => { setQuery(e.target.value); onChange(e.target.value); }} list="fellowship-picker-options" disabled={disabled} autoComplete="off" className="w-full min-h-11 rounded-bo-md border border-bo-line-strong bg-bo-surface-muted px-4 py-3 text-bo-body text-bo-ink" />
    <datalist id="fellowship-picker-options">{matches.map((option) => <option key={option.id} value={option.name} />)}{query.trim() && !exact && <option value={`Add '${titleCaseName(query)}'`} />}</datalist>
  </label>;
}
