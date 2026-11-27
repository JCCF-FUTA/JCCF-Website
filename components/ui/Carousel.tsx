'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import type { Tone } from './Button';
import { IconButton } from './Button';

/**
 * Native scroll-snap carousel with prev/next buttons and a progress bar (DESIGN §C21).
 * Buttons scroll by one card; disabled at the ends; arrow keys scroll when focused.
 * `autoPlay` (ms) advances one card at a time and loops. It has a visible pause button (WCAG 2.2.2),
 * holds while a mouse is over it or a key has focus inside it, restarts its timer after any swipe or tap,
 * stops off-screen, and starts paused when the visitor prefers reduced motion.
 */
export function Carousel({
  label,
  children,
  trackClassName,
  tone = 'light',
  controlsClassName,
  pinTrack,
  autoPlay,
}: {
  label: string;
  children: React.ReactNode;
  trackClassName?: string;
  tone?: Tone;
  controlsClassName?: string;
  /** Also mark the track for the pinned horizontal scroll (M6) on expanded+ */
  pinTrack?: boolean;
  /** Milliseconds between automatic steps. Omit for a manual carousel. */
  autoPlay?: number;
}) {
  const ref = useRef<HTMLUListElement>(null);
  const [state, setState] = useState({ start: true, end: false, progress: 0 });
  const [playing, setPlaying] = useState(false);
  const [held, setHeld] = useState(false);
  const [visible, setVisible] = useState(false);
  const [restart, setRestart] = useState(0);
  const touched = useCallback(() => setRestart((n) => n + 1), []);

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setState({ start: el.scrollLeft <= 4, end: el.scrollLeft >= max - 4, progress: max > 0 ? el.scrollLeft / max : 1 });
  }, []);

  useEffect(() => {
    update();
    const el = ref.current;
    // When the motion layer pins this track (M6), progress comes from the page scroll instead.
    const onPin = (e: Event) => {
      const p = (e as CustomEvent<number>).detail;
      setState({ start: p <= 0.01, end: p >= 0.99, progress: p });
    };
    el?.addEventListener('scroll', update, { passive: true });
    el?.addEventListener('jccf:pin-progress', onPin);
    window.addEventListener('resize', update);
    return () => {
      el?.removeEventListener('scroll', update);
      el?.removeEventListener('jccf:pin-progress', onPin);
      window.removeEventListener('resize', update);
    };
  }, [update]);

  // Auto-play starts on mount unless the visitor asked for less motion.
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

  useEffect(() => {
    if (!autoPlay || !playing || held || !visible) return;
    const id = window.setInterval(() => {
      const el = ref.current;
      if (!el || document.hidden || el.closest('.is-pinned')) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0) return;
      if (el.scrollLeft >= max - 4) el.scrollTo({ left: 0, behavior: 'smooth' });
      else by(1);
    }, autoPlay);
    return () => window.clearInterval(id);
    // `restart` resets the timer after the visitor moves the carousel themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlay, playing, held, visible, restart]);

  const by = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const card = el.firstElementChild as HTMLElement | null;
    const gap = parseFloat(getComputedStyle(el).columnGap || '16') || 16;
    const step = card ? card.offsetWidth + gap : el.clientWidth * 0.8;
    if (el.closest('.is-pinned')) {
      el.dispatchEvent(new CustomEvent('jccf:pin-step', { detail: dir * step }));
      return;
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: dir * step, behavior: reduce ? 'auto' : 'smooth' });
  };

  return (
    <div
      onPointerEnter={autoPlay ? (e) => { if (e.pointerType === 'mouse') setHeld(true); } : undefined}
      onPointerLeave={autoPlay ? (e) => { if (e.pointerType === 'mouse') setHeld(false); } : undefined}
      onFocus={autoPlay ? (e) => { if (e.target.matches(':focus-visible:not([data-autoplay-toggle])')) setHeld(true); } : undefined}
      onBlur={autoPlay ? (e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHeld(false); } : undefined}
    >
      <ul
        ref={ref}
        tabIndex={0}
        role="list"
        aria-label={label}
        data-pin-track={pinTrack ? '' : undefined}
        onPointerDown={autoPlay ? touched : undefined}
        onWheel={autoPlay ? touched : undefined}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') { e.preventDefault(); by(1); }
          if (e.key === 'ArrowLeft') { e.preventDefault(); by(-1); }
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
      <div className={cn('mt-6 flex items-center gap-4', controlsClassName)}>
        <div className={cn('h-0.5 flex-1 overflow-hidden rounded-full', tone === 'stage' ? 'bg-white/15' : 'bg-outline-variant')} aria-hidden="true">
          <div
            className={cn('h-full origin-left rounded-full transition-transform duration-200', tone === 'stage' ? 'bg-stage-accent' : 'bg-primary')}
            style={{ transform: `scaleX(${Math.max(0.08, state.progress)})` }}
          />
        </div>
        <div className="flex gap-2" data-carousel-arrows>
          {autoPlay && (
            <IconButton
              icon={playing ? 'pause' : 'play_arrow'}
              label={playing ? `Pause ${label}` : `Play ${label}`}
              variant="standard"
              tone={tone}
              onClick={() => setPlaying((p) => !p)}
              data-autoplay-toggle=""
            />
          )}
          <IconButton icon="arrow_back" label="Previous" variant="outlined" tone={tone} onClick={() => { touched(); by(-1); }} disabled={state.start} />
          <IconButton icon="arrow_forward" label="Next" variant="outlined" tone={tone} onClick={() => { touched(); by(1); }} disabled={state.end} />
        </div>
      </div>
    </div>
  );
}
