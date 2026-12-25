'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';

export type HeroSlide = { label: string; content: React.ReactNode };

/**
 * The Home hero as a slideshow: full-screen slides stacked on top of each other, crossfading.
 *
 * It moves on by itself every `interval` ms, and Previous/Next buttons move it by hand. It only runs while
 * at least 30% of the hero is on screen and the tab is visible, and it holds while a mouse is over it or
 * something inside has focus (a tapped button keeps focus, so after a manual move it stays put until the
 * visitor taps elsewhere), so a slide never changes under someone typing in the search or about to click.
 * The buttons sit in a row below the slide's buttons on phones, and at the bottom right on wide screens. While it is held, slide changes are announced politely. With reduced motion slides
 * swap without the fade. Hidden slides are inert, so their links and fields can't be reached by Tab or a
 * screen reader.
 */
export function HeroSlider({ slides, initial = 0, interval = 7000, label }: { slides: HeroSlide[]; initial?: number; interval?: number; label: string }) {
  const n = slides.length;
  const [active, setActive] = useState(initial);
  const [held, setHeld] = useState(false);
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const ref = useRef<HTMLElement>(null);
  const id = useId();

  useEffect(() => {
    const el = ref.current;
    const io = el ? new IntersectionObserver(([e]) => setInView(e.intersectionRatio >= 0.3), { threshold: [0, 0.3, 0.6, 1] }) : null;
    if (el) io!.observe(el);
    const onVis = () => setTabVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => { io?.disconnect(); document.removeEventListener('visibilitychange', onVis); };
  }, []);

  const running = !held && inView && tabVisible && n > 1;
  const go = (step: number) => setActive((a) => (a + step + n) % n);
  // A fresh timer after every change, so a slide never follows straight after a hover or focus ends.
  useEffect(() => {
    if (!running) return;
    const id = window.setTimeout(() => setActive((a) => (a + 1) % n), interval);
    return () => window.clearTimeout(id);
  }, [running, active, interval, n]);

  return (
    <section
      ref={ref}
      data-hero
      aria-roledescription="carousel"
      aria-label={label}
      className="theme-stage relative isolate"
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHeld(true); }}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') setHeld(false); }}
      onFocus={() => setHeld(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHeld(false); }}
    >
      {/* One column the width of the screen: an auto column would grow to the widest slide's content */}
      <div id={`${id}-slides`} aria-live={running ? 'off' : 'polite'} className="grid grid-cols-1">
        {slides.map((s, i) => (
          <div
            key={i}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${n}: ${s.label}`}
            aria-hidden={i !== active}
            inert={i !== active}
            className={cn(
              '[grid-area:1/1] transition-opacity duration-700 ease-out motion-reduce:transition-none',
              i === active ? 'z-10 opacity-100' : 'z-0 opacity-0',
            )}
          >
            {s.content}
          </div>
        ))}
      </div>

      {n > 1 && (
        // Phones: a row of their own below the slide's buttons and search, so they never sit on the headline.
        // Wide screens: over the slide, bottom right.
        <div className="relative z-20 pb-6 expanded:pointer-events-none expanded:absolute expanded:inset-x-0 expanded:bottom-5 expanded:pb-0">
          <div className="container-page flex gap-2 expanded:justify-end">
            {([[-1, 'arrow_back', 'Previous slide'], [1, 'arrow_forward', 'Next slide']] as const).map(([step, icon, name]) => (
              <button
                key={step}
                type="button"
                data-snow="button"
                onClick={() => go(step)}
                aria-controls={`${id}-slides`}
                aria-label={name}
                title={name}
                className="pointer-events-auto inline-flex size-12 items-center justify-center rounded-full border border-white/25 bg-black/45 text-white transition-[background-color,transform] duration-150 hover:bg-black/65 active:scale-95"
              >
                <Icon name={icon} />
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
