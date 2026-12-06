'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { IconButton, type Tone } from './Button';

/** Slide transition length (ms) and curve: DESIGN §8.1 emphasized-decelerate. */
const SLIDE_MS = 450;
const ease = (t: number) => 1 - Math.pow(1 - t, 4); // close to cubic-bezier(.05,.7,.1,1), cheap to compute

/**
 * Native scroll-snap carousel (DESIGN §C21): swipe, trackpad, or arrow keys when focused.
 *
 * `autoPlay` (ms per slide) advances one card at a time and loops, with a visible Pause/Play button
 * (WCAG 2.2.2). It only runs while at least 30% of the carousel is on screen and the tab is visible, holds
 * while a mouse is over it or a key has focus inside it, pauses once the visitor swipes, scrolls or uses the
 * arrow keys (Play resumes it), and never starts when the visitor prefers reduced motion.
 */
export function Carousel({
  label,
  children,
  trackClassName,
  autoPlay,
  tone = 'light',
}: {
  label: string;
  children: React.ReactNode;
  trackClassName?: string;
  /** Milliseconds per slide. Omit for a manual carousel. */
  autoPlay?: number;
  /** Background the carousel sits on, for the Pause/Play button. */
  tone?: Tone;
}) {
  const ref = useRef<HTMLUListElement>(null);
  const anim = useRef(0);
  const [canPlay, setCanPlay] = useState(false); // autoplay allowed (not reduced motion)
  const [playing, setPlaying] = useState(false);
  const [held, setHeld] = useState(false);
  const [inView, setInView] = useState(false);
  const [tabVisible, setTabVisible] = useState(true);

  useEffect(() => {
    if (!autoPlay) return;
    const ok = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setCanPlay(ok);
    setPlaying(ok);
  }, [autoPlay]);

  useEffect(() => {
    const el = ref.current;
    if (!autoPlay || !el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.intersectionRatio >= 0.3), { threshold: [0, 0.3, 0.6, 1] });
    io.observe(el);
    const onVis = () => setTabVisible(!document.hidden);
    onVis();
    document.addEventListener('visibilitychange', onVis);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', onVis); };
  }, [autoPlay]);

  /** Scroll to `left` over SLIDE_MS (snap is switched off while moving so it doesn't fight the animation). */
  const glide = useCallback((left: number) => {
    const el = ref.current;
    if (!el) return;
    cancelAnimationFrame(anim.current);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.scrollLeft = left; return; }
    const from = el.scrollLeft;
    const start = performance.now();
    el.style.scrollSnapType = 'none';
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / SLIDE_MS);
      el.scrollLeft = from + (left - from) * ease(t);
      if (t < 1) anim.current = requestAnimationFrame(step);
      else el.style.scrollSnapType = '';
    };
    anim.current = requestAnimationFrame(step);
  }, []);

  const by = useCallback((dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const card = el.firstElementChild as HTMLElement | null;
    const gap = parseFloat(getComputedStyle(el).columnGap || '16') || 16;
    const stepPx = card ? card.offsetWidth + gap : el.clientWidth * 0.8;
    const max = el.scrollWidth - el.clientWidth;
    glide(Math.max(0, Math.min(max, Math.round(el.scrollLeft / stepPx + dir) * stepPx)));
  }, [glide]);

  const running = Boolean(autoPlay) && playing && !held && inView && tabVisible;

  // A fresh interval each time it (re)starts, so a slide never follows straight after hover, focus or Play.
  useEffect(() => {
    if (!running || !autoPlay) return;
    const id = window.setInterval(() => {
      const el = ref.current;
      if (!el) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0) return;
      if (el.scrollLeft >= max - 4) glide(0);
      else by(1);
    }, autoPlay);
    return () => window.clearInterval(id);
  }, [running, autoPlay, by, glide]);

  useEffect(() => () => cancelAnimationFrame(anim.current), []);

  /** The visitor took control: stop until they press Play. */
  const takeOver = () => { cancelAnimationFrame(anim.current); if (ref.current) ref.current.style.scrollSnapType = ''; setPlaying(false); };

  return (
    <div>
      <ul
        ref={ref}
        tabIndex={0}
        role="list"
        aria-label={label}
        onPointerEnter={autoPlay ? (e) => { if (e.pointerType === 'mouse') setHeld(true); } : undefined}
        onPointerLeave={autoPlay ? (e) => { if (e.pointerType === 'mouse') setHeld(false); } : undefined}
        onFocus={autoPlay ? () => setHeld(true) : undefined}
        onBlur={autoPlay ? (e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHeld(false); } : undefined}
        onPointerDown={autoPlay ? (e) => { if (e.pointerType !== 'mouse') takeOver(); } : undefined}
        onWheel={autoPlay ? (e) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) takeOver(); } : undefined}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') { e.preventDefault(); takeOver(); by(1); }
          if (e.key === 'ArrowLeft') { e.preventDefault(); takeOver(); by(-1); }
        }}
        className={cn(
          'snap-row gap-4 medium:gap-6',
          // Bleed to the screen edge on phones/tablets so cards aren't cut at the page padding.
          '-mx-6 px-6 scroll-pl-6 expanded:mx-0 expanded:px-0 expanded:scroll-pl-0',
          trackClassName,
        )}
      >
        {children}
      </ul>
      {autoPlay && canPlay && (
        <div className="mt-4 flex justify-end">
          <IconButton
            icon={playing ? 'pause' : 'play_arrow'}
            label={playing ? `Pause ${label.toLowerCase()} slideshow` : `Play ${label.toLowerCase()} slideshow`}
            variant="outlined"
            tone={tone}
            onClick={() => setPlaying((p) => !p)}
          />
        </div>
      )}
    </div>
  );
}
