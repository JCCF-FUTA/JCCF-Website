'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';

/**
 * Native scroll-snap carousel (DESIGN §C21): swipe, trackpad, or arrow keys when focused. No visible controls.
 * `autoPlay` (ms) advances one card at a time and loops. Because there is no pause button, it holds while a
 * mouse is over it or a key has focus inside it, stops for good once the visitor swipes, scrolls or taps it
 * (they have taken control), stops off-screen, and never starts when the visitor prefers reduced motion.
 */
export function Carousel({
  label,
  children,
  trackClassName,
  autoPlay,
}: {
  label: string;
  children: React.ReactNode;
  trackClassName?: string;
  /** Milliseconds between automatic steps. Omit for a manual carousel. */
  autoPlay?: number;
}) {
  const ref = useRef<HTMLUListElement>(null);
  const [playing, setPlaying] = useState(false);
  const [held, setHeld] = useState(false);
  const [visible, setVisible] = useState(false);
  const stop = () => setPlaying(false);

  useEffect(() => {
    if (!autoPlay) return;
    setPlaying(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, [autoPlay]);

  useEffect(() => {
    const el = ref.current;
    if (!autoPlay || !el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, [autoPlay]);

  const by = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const card = el.firstElementChild as HTMLElement | null;
    const gap = parseFloat(getComputedStyle(el).columnGap || '16') || 16;
    const step = card ? card.offsetWidth + gap : el.clientWidth * 0.8;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: dir * step, behavior: reduce ? 'auto' : 'smooth' });
  };

  useEffect(() => {
    if (!autoPlay || !playing || held || !visible) return;
    const id = window.setInterval(() => {
      const el = ref.current;
      if (!el || document.hidden) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0) return;
      if (el.scrollLeft >= max - 4) el.scrollTo({ left: 0, behavior: 'smooth' });
      else by(1);
    }, autoPlay);
    return () => window.clearInterval(id);
  }, [autoPlay, playing, held, visible]);

  return (
    <ul
      ref={ref}
      tabIndex={0}
      role="list"
      aria-label={label}
      onPointerEnter={autoPlay ? (e) => { if (e.pointerType === 'mouse') setHeld(true); } : undefined}
      onPointerLeave={autoPlay ? (e) => { if (e.pointerType === 'mouse') setHeld(false); } : undefined}
      onFocus={autoPlay ? () => setHeld(true) : undefined}
      onBlur={autoPlay ? (e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHeld(false); } : undefined}
      onPointerDown={autoPlay ? stop : undefined}
      onWheel={autoPlay ? (e) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) stop(); } : undefined}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') { e.preventDefault(); stop(); by(1); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); stop(); by(-1); }
      }}
      className={cn(
        'snap-row gap-4 medium:gap-6',
        // Bleed to the screen edge on phones/tablets so cards aren't cut at the page padding.
        '-mx-4 px-4 scroll-pl-4 medium:-mx-6 medium:px-6 medium:scroll-pl-6 expanded:mx-0 expanded:px-0 expanded:scroll-pl-0',
        trackClassName,
      )}
    >
      {children}
    </ul>
  );
}
