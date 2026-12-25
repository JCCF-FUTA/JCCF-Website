'use client';

import { useEffect, useRef, useState } from 'react';
import { inSeason, lagosDateParts, SEASONS } from '@/lib/seasons';

type Flake = { x: number; y: number; r: number; v: number; drift: number; a: number; life?: number };
type Ball = { x: number; y: number; r: number; vx: number; vy: number; stack: number; still: boolean; dropY?: number };
const interactive = (node: EventTarget | null) => node instanceof Element && !!node.closest('a,button,input,select,textarea,[role="button"]');

/** The public seasonal snow easter egg. It keeps input on the page available while tracking pointer activity. */
export function SnowEasterEgg({ backoffice = false }: { backoffice?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState(false);
  const [off, setOff] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [built, setBuilt] = useState(false);
  const season = ready && inSeason(lagosDateParts().date, SEASONS.snow.start, SEASONS.snow.end);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setReducedMotion(media.matches);
    change(); setReady(true); media.addEventListener('change', change);
    if (backoffice) {
      try { const enabled = localStorage.getItem('bo.seasons.on') === 'on'; setOff(!enabled); setActive(enabled); } catch { setOff(true); }
      const sync = (event: Event) => {
        const enabled = (event as CustomEvent<boolean>).detail === true;
        setOff(!enabled); setActive(enabled);
      };
      window.addEventListener('bo-season-toggle', sync);
      return () => { media.removeEventListener('change', change); window.removeEventListener('bo-season-toggle', sync); };
    }
    return () => media.removeEventListener('change', change);
  }, [backoffice]);

  useEffect(() => {
    if (!season || reducedMotion || off || backoffice) { if (!backoffice || !season || reducedMotion || off) setActive(false); return; }
    let timer = window.setTimeout(() => setActive(true), 5000);
    const reset = () => { if (!active) { window.clearTimeout(timer); timer = window.setTimeout(() => setActive(true), 5000); } };
    window.addEventListener('pointermove', reset, { passive: true });
    window.addEventListener('keydown', reset);
    return () => { window.clearTimeout(timer); window.removeEventListener('pointermove', reset); window.removeEventListener('keydown', reset); };
  }, [season, reducedMotion, off, active, backoffice]);

  useEffect(() => {
    const el = canvas.current;
    if (!active || !season || reducedMotion || !el) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    let w = window.innerWidth, h = window.innerHeight, raf = 0, last = 0, px = 0, py = 0, pt = 0, drag: Ball | null = null;
    const bank = new Float32Array(240);
    const flakes: Flake[] = Array.from({ length: w < 600 ? 24 : 56 }, () => { const r = .7 + Math.random() * 2.1; return { x: Math.random() * w, y: Math.random() * h, r, v: 8 + r * 11, drift: 4 + Math.random() * 12, a: .18 + r * .25 }; });
    const balls: Ball[] = [];
    const idx = (x: number) => Math.max(0, Math.min(bank.length - 1, Math.floor(x / w * (bank.length - 1))));
    const ground = (x: number) => h - bank[idx(x)];
    const resize = () => { w = window.innerWidth; h = window.innerHeight; el.width = w; el.height = h; };
    const scatter = (x: number, y: number, n = 9) => { for (let i = 0; i < n; i++) flakes.push({ x, y, r: .8 + Math.random() * 2, v: -40 - Math.random() * 130, drift: (Math.random() - .5) * 180, a: .8, life: .8 + Math.random() * .5 }); };
    const down = (e: PointerEvent) => {
      if (interactive(e.target) || e.clientY < h - 75) return;
      const existing = balls.find((ball) => ball.still && Math.hypot(ball.x - e.clientX, ball.y - e.clientY) <= ball.r + 10);
      if (existing) { drag = existing; drag.still = false; drag.vy = 0; return; }
      drag = { x: e.clientX, y: e.clientY, r: 7, vx: 0, vy: 0, stack: 1, still: false };
      balls.push(drag);
    };
    const move = (e: PointerEvent) => {
      const dt = Math.max(1, e.timeStamp - pt), speed = Math.hypot(e.clientX - px, e.clientY - py) / dt * 1000;
      if (active && e.clientY > h - 65 && speed > 220) { const k = idx(e.clientX); bank[k] = Math.max(0, bank[k] - 5); scatter(e.clientX, e.clientY, 4); }
      if (drag) {
        const k = idx(e.clientX), old = bank[k]; bank[k] = Math.max(0, old - 1.2);
        drag.r = Math.min(34, drag.r + Math.max(0, old - bank[k]) * .18 + Math.abs(e.movementX) * .008);
        drag.vx = e.movementX * 8; drag.x = e.clientX; drag.y = Math.min(h - drag.r - 2, e.clientY);
      }
      px = e.clientX; py = e.clientY; pt = e.timeStamp;
    };
    const up = () => {
      if (!drag) return;
      const b = drag; drag = null;
      const hit = balls.find((o) => o !== b && o.still && Math.hypot(o.x - b.x, o.y - b.y) < o.r + b.r + 8);
        if (hit && b.r < hit.r * .85 && hit.stack < 3) {
        hit.stack++; balls.splice(balls.indexOf(b), 1);
        if (hit.stack === 3) { setBuilt(true); window.setTimeout(() => setBuilt(false), 3000); }
      } else { b.vy = -80; b.still = false; b.dropY = b.y; }
    };
    const draw = (now: number) => {
      if (document.hidden) { raf = 0; return; }
      const dt = Math.min(.05, Math.max(0, (now - (last || now)) / 1000)); last = now;
      ctx.clearRect(0, 0, w, h);
      for (let fi = flakes.length - 1; fi >= 0; fi--) {
        const f = flakes[fi];
        if (f.life != null) { f.life -= dt; if (f.life <= 0) { flakes.splice(fi, 1); continue; } }
        f.y += f.v * dt; f.x += (Math.sin(now / 1400 + f.r) * f.drift + 7) * dt;
        const k = idx(f.x);
        if (f.v > 0 && f.y >= ground(f.x) - f.r) { bank[k] = Math.min(74, bank[k] + f.r * .42); f.y = -4; f.x = Math.random() * w; }
        if (f.v < 0 && f.y < -8) { flakes.splice(fi, 1); continue; }
        ctx.globalAlpha = f.a * (f.life == null ? 1 : Math.min(1, f.life)); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = .92; ctx.fillStyle = '#fffdf8'; ctx.beginPath(); ctx.moveTo(0, h);
      for (let i = 0; i < bank.length; i++) ctx.lineTo(i / (bank.length - 1) * w, h - bank[i]);
      ctx.lineTo(w, h); ctx.fill(); ctx.globalAlpha = 1;
      for (let i = balls.length - 1; i >= 0; i--) {
        const b = balls[i];
        if (!b.still) { b.vy += 520 * dt; b.x += b.vx * dt; b.y += b.vy * dt; if (b.y + b.r >= ground(b.x)) { const fast = b.vy > 280; if (fast && (b.dropY ?? b.y) < h * .62) { scatter(b.x, ground(b.x), 22); balls.splice(i, 1); continue; } b.y = ground(b.x) - b.r; b.vy = b.vy > 45 ? -b.vy * .18 : 0; if (!b.vy) b.still = true; } }
        ctx.fillStyle = '#fffdf8'; ctx.strokeStyle = 'rgba(80,75,70,.16)';
        for (let s = 0; s < b.stack; s++) { const radius = b.r * (1 - s * .2), cy = b.y - s * b.r * 1.25; ctx.beginPath(); ctx.arc(b.x, cy, radius, 0, 7); ctx.fill(); ctx.stroke(); }
        if (b.stack >= 2) {
          ctx.fillStyle = '#c0161f'; ctx.fillRect(b.x - b.r * .38, b.y - b.r * (b.stack === 3 ? 1.23 : .78), b.r * .76, Math.max(3, b.r * .12));
        }
        if (b.stack === 3) {
          const headY = b.y - b.r * 2.5;
          ctx.fillStyle = '#1a1717'; ctx.beginPath(); ctx.arc(b.x - b.r * .16, headY - b.r * .04, 1.5, 0, 7); ctx.arc(b.x + b.r * .15, headY - b.r * .04, 1.5, 0, 7); ctx.fill();
          ctx.fillStyle = '#f07828'; ctx.beginPath(); ctx.moveTo(b.x, headY + b.r * .03); ctx.lineTo(b.x + b.r * .44, headY + b.r * .12); ctx.lineTo(b.x, headY + b.r * .2); ctx.fill();
          ctx.strokeStyle = '#76512e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(b.x - b.r * .7, b.y - b.r * .8); ctx.lineTo(b.x - b.r * 1.55, b.y - b.r * 1.15); ctx.moveTo(b.x + b.r * .7, b.y - b.r * .8); ctx.lineTo(b.x + b.r * 1.5, b.y - b.r * 1.12); ctx.stroke();
        }
      }
      raf = requestAnimationFrame(draw);
    };
    const start = () => { if (!document.hidden && !raf) raf = requestAnimationFrame(draw); };
    const visibility = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else start(); };
    resize(); start(); window.addEventListener('resize', resize, { passive: true }); window.addEventListener('pointerdown', down); window.addEventListener('pointermove', move, { passive: true }); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up); document.addEventListener('visibilitychange', visibility);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); window.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); document.removeEventListener('visibilitychange', visibility); };
  }, [active, season, reducedMotion]);

  if (!ready || !season) return null;
  if (backoffice) return active && !reducedMotion ? <canvas ref={canvas} aria-hidden="true" className="snow-easter-canvas" /> : null;
  const toggle = () => { if (reducedMotion) return; setOff(active); if (!active) setActive(true); else setActive(false); };
  return <>
    {active && !reducedMotion && <canvas ref={canvas} aria-hidden="true" className="snow-easter-canvas" />}
    <button type="button" className={`snow-easter-toggle${reducedMotion ? ' reduced' : ''}`} aria-label={reducedMotion ? 'Reduced motion is on' : active ? 'Turn snow off' : 'Turn snow on'} aria-pressed={active} onClick={toggle} title={reducedMotion ? 'Reduced motion is on' : active ? 'Turn snow off' : 'Turn snow on'}>
      {reducedMotion ? 'Reduced motion is on' : '❄'}
    </button>
    {built && <div className="snow-easter-note" role="status">Built by the fellowship</div>}
  </>;
}
