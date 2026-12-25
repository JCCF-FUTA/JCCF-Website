'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { inSeason, lagosDateParts, SEASONS } from '@/lib/seasons';

const PUBLIC_STORAGE = 'jccf.seasons.off';
const OFFICE_STORAGE = 'bo.seasons.on';
const CONFETTI = Array.from({ length: 12 }, (_, i) => i);

/** Public seasonal snow, with an independent opt-in control in the back office. */
export function SeasonalEffects({ backoffice = false }: { backoffice?: boolean }) {
  const pathname = usePathname();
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
  const snow = !backoffice && ready && !off && inSeason(date, SEASONS.snow.start, SEASONS.snow.end);
  const newYear = ready && !off && inSeason(date, SEASONS.newYear.start, SEASONS.newYear.end);

  useEffect(() => {
    if (!snow) {
      document.querySelectorAll('.snow-capped').forEach((node) => node.classList.remove('snow-capped'));
      return;
    }
    const selector = 'h1,h2,section,article,button,[data-snow-target]';
    const nodes = Array.from(document.querySelectorAll<HTMLElement>(selector)).filter((node) => !node.closest('[data-bo]') && !node.closest('.season-toggle,.season-greeting'));
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      nodes.forEach((node) => node.classList.add('snow-capped'));
      return;
    }
    const observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (entry.isIntersecting) { entry.target.classList.add('snow-capped'); observer.unobserve(entry.target); }
    }), { threshold: 0.12 });
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [snow, pathname]);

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
      Seasonal effects {off ? 'off' : 'on'}
    </button>}
  </>;
}
