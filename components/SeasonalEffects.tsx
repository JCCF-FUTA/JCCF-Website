'use client';

import { useEffect, useState } from 'react';
import { inSeason, lagosDateParts, SEASONS } from '@/lib/seasons';

const STORAGE = 'jccf.seasons.off';
const CONFETTI = Array.from({ length: 12 }, (_, i) => i);

/** Lightweight seasonal overlay. Effects are CSS-only and can be disabled for the current browser. */
export function SeasonalEffects({ backoffice = false }: { backoffice?: boolean }) {
  const [ready, setReady] = useState(false);
  const [off, setOff] = useState(false);
  const [year, setYear] = useState('');
  const [showGreeting, setShowGreeting] = useState(false);

  useEffect(() => {
    const date = lagosDateParts();
    let disabled = false;
    try { disabled = localStorage.getItem(STORAGE) === 'off'; } catch { /* private browsing may block storage */ }
    setOff(disabled);
    setYear(date.year);
    const active = inSeason(date.date, SEASONS.newYear.start, SEASONS.newYear.end);
    const key = `jccf.newyear.${date.year}`;
    let firstToday = true;
    try { firstToday = localStorage.getItem(key) !== date.date; } catch { /* still show the greeting for this page load */ }
    if (!disabled && active && firstToday) {
      try { localStorage.setItem(key, date.date); } catch { /* effect remains session-only */ }
      setShowGreeting(true);
      window.setTimeout(() => setShowGreeting(false), 6500);
    }
    setReady(true);
  }, []);

  const date = ready ? lagosDateParts().date : '';
  const snow = ready && !off && inSeason(date, SEASONS.snow.start, SEASONS.snow.end);
  const newYear = ready && !off && inSeason(date, SEASONS.newYear.start, SEASONS.newYear.end);

  return <>
    {snow && <div aria-hidden className="season-snow" />}
    {showGreeting && newYear && <div role="status" className="season-greeting">
      {CONFETTI.map((n) => <i key={n} style={{ left: `${(n * 37) % 100}%`, animationDelay: `${(n % 4) * 70}ms` }} />)}
      <span>Happy New Year {year}</span>
    </div>}
    {ready && <button type="button" className={`season-toggle${backoffice ? ' season-toggle-bo' : ''}`} aria-pressed={!off}
      onClick={() => { const next = !off; setOff(next); try { localStorage.setItem(STORAGE, next ? 'off' : 'on'); } catch { /* applies until navigation */ } }}>
      Seasonal effects {off ? 'off' : 'on'}
    </button>}
  </>;
}
