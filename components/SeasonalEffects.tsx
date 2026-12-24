'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { inSeason, lagosDateParts, SEASONS } from '@/lib/seasons';

const PUBLIC_STORAGE = 'jccf.seasons.off';
const OFFICE_STORAGE = 'bo.seasons.on';
const CONFETTI = Array.from({ length: 12 }, (_, i) => i);
type Flake = { x: number; y: number; r: number; speed: number; drift: number; phase: number };

/** Public seasonal snow, with an independent opt-in control in the back office. */
export function SeasonalEffects({ backoffice = false }: { backoffice?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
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
    const el = canvas.current;
    if (!snow || !el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    const flakes: Flake[] = [];
    let width = 0;
    let height = 0;
    let frame = 0;
    let previous = 0;
    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      el.width = width;
      el.height = height;
      const count = width < 600 ? 20 : 50;
      flakes.length = 0;
      for (let i = 0; i < count; i++) flakes.push({ x: Math.random() * width, y: Math.random() * height, r: 0.7 + Math.random() * 1.3, speed: 9 + Math.random() * 13, drift: 3 + Math.random() * 8, phase: Math.random() * 6.28 });
    };
    const draw = (time: number) => {
      if (document.hidden) { frame = 0; return; }
      const dt = Math.min(0.05, (time - (previous || time)) / 1000);
      previous = time;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = 'rgba(255,255,255,.72)';
      for (const f of flakes) {
        f.y += f.speed * dt;
        f.x += Math.sin(time / 1800 + f.phase) * f.drift * dt;
        if (f.y > height + 3) { f.y = -3; f.x = Math.random() * width; }
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
      }
      frame = requestAnimationFrame(draw);
    };
    const start = () => { if (!document.hidden && !frame) { previous = 0; frame = requestAnimationFrame(draw); } };
    const visibility = () => { if (document.hidden) { cancelAnimationFrame(frame); frame = 0; } else start(); };
    resize(); start();
    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', visibility);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', resize); document.removeEventListener('visibilitychange', visibility); };
  }, [snow]);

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
  };

  return <>
    {snow && <canvas ref={canvas} aria-hidden="true" className="season-flakes" />}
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
