'use client';

import { useEffect, useState } from 'react';
import { inSeason, lagosDateParts, SEASONS } from '@/lib/seasons';

const PUBLIC_STORAGE = 'jccf.seasons.off';
const OFFICE_STORAGE = 'bo.seasons.on';
const CONFETTI = Array.from({ length: 12 }, (_, i) => i);

/** The New Year greeting, with an independent opt-in control in the back office. */
export function SeasonalEffects({ backoffice = false }: { backoffice?: boolean }) {
  const [ready, setReady] = useState(false);
  const [off, setOff] = useState(true);
  const [year, setYear] = useState('');
  const [showGreeting, setShowGreeting] = useState(false);

  useEffect(() => {
    const date = lagosDateParts();
    let enabled = !backoffice;
    let firstToday = true;
    try {
      enabled = backoffice ? localStorage.getItem(OFFICE_STORAGE) === 'on' : localStorage.getItem(PUBLIC_STORAGE) !== 'off';
      firstToday = localStorage.getItem(`${backoffice ? 'bo' : 'jccf'}.newyear.${date.year}`) !== date.date;
    } catch { /* blocked storage uses the safe default for this browser session */ }
    setOff(!enabled);
    setYear(date.year);
    const active = inSeason(date.date, SEASONS.newYear.start, SEASONS.newYear.end);
    if (enabled && active && firstToday) {
      try { localStorage.setItem(`${backoffice ? 'bo' : 'jccf'}.newyear.${date.year}`, date.date); } catch { /* session-only greeting */ }
      setShowGreeting(true);
      window.setTimeout(() => setShowGreeting(false), 6500);
    }
    setReady(true);
  }, [backoffice]);

  const date = ready ? lagosDateParts().date : '';
  const newYear = ready && !off && inSeason(date, SEASONS.newYear.start, SEASONS.newYear.end);

  const toggle = () => {
    const enabled = off;
    setOff(!enabled);
    try { localStorage.setItem(backoffice ? OFFICE_STORAGE : PUBLIC_STORAGE, enabled ? 'on' : 'off'); } catch { /* applies until navigation */ }
    if (backoffice) window.dispatchEvent(new CustomEvent('bo-season-toggle', { detail: enabled }));
  };

  return <>
    {showGreeting && newYear && <div role="status" className="season-greeting">
      {CONFETTI.map((n) => <i key={n} aria-hidden="true" style={{ left: `${(n * 37) % 100}%`, animationDelay: `${(n % 4) * 70}ms` }} />)}
      <span>Happy New Year {year}</span>
    </div>}
    {ready && <button type="button" className={`season-toggle${backoffice ? ' season-toggle-bo' : ' season-toggle-footer'}`} aria-pressed={!off}
      onClick={toggle}>
      New Year greeting {off ? 'off' : 'on'}
    </button>}
  </>;
}
