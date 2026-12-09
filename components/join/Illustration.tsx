import type { IllustrationName } from '@/lib/join/guide';
import { cn } from '@/lib/cn';

/**
 * Line drawings for the registration steps, drawn in code (no image files, no clip art, no faces).
 * One grammar for all eight: 160×120 box, 2.5 stroke, round caps and joins, no fills; brand red lines with
 * a single yellow (tertiary) trace each. Decorative: the step text carries the meaning, so aria-hidden.
 * `data-draw`: the motion system draws the strokes in once as they scroll into view (lib/motion/draw.ts);
 * without JavaScript or with reduced motion they're simply shown.
 */
const Y = { stroke: 'var(--color-tertiary)' };

const art: Record<IllustrationName, React.ReactNode> = {
  // The constitution: an open book, lines of text, a ribbon
  book: (
    <>
      <path d="M80 34 C64 26 44 24 24 28 V94 C44 90 64 92 80 100 C96 92 116 90 136 94 V28 C116 24 96 26 80 34 Z" />
      <path d="M80 34 V100" />
      <path d="M36 44 C48 42 60 43 70 47 M36 56 C48 54 60 55 70 59 M36 68 C48 66 60 67 70 71" />
      <path d="M90 47 C100 43 112 42 124 44 M90 59 C100 55 112 54 124 56" />
      <path d="M108 26 V52 L114 46 L120 52 V25" style={Y} />
    </>
  ),
  // Requirements: a clipboard with three ticked rows
  checklist: (
    <>
      <rect x="42" y="18" width="76" height="92" rx="8" />
      <path d="M64 18 V12 H96 V18" />
      <rect x="56" y="36" width="12" height="12" rx="2" />
      <rect x="56" y="58" width="12" height="12" rx="2" />
      <rect x="56" y="80" width="12" height="12" rx="2" />
      <path d="M76 42 H104 M76 64 H104 M76 86 H96" />
      <path d="M58 42 L61 45 L67 38 M58 64 L61 67 L67 60" />
      <path d="M58 86 L61 89 L67 82" style={Y} />
    </>
  ),
  // The application letter: an envelope with the letter rising out of it
  letter: (
    <>
      <path d="M50 58 V20 H110 V58" />
      <path d="M62 32 H98 M62 42 H98 M62 52 H86" />
      <path d="M30 50 L80 82 L130 50" />
      <rect x="30" y="50" width="100" height="58" rx="6" />
      <path d="M30 108 L68 76 M130 108 L92 76" />
      <circle cx="80" cy="82" r="7" style={Y} />
    </>
  ),
  // The committee meeting: a table, chairs round it, two speech bubbles
  meeting: (
    <>
      <ellipse cx="80" cy="84" rx="44" ry="14" />
      <path d="M50 96 V110 M110 96 V110" />
      <rect x="20" y="70" width="14" height="22" rx="4" />
      <rect x="126" y="70" width="14" height="22" rx="4" />
      <rect x="73" y="102" width="14" height="10" rx="3" />
      <path d="M30 18 H72 A6 6 0 0 1 78 24 V40 A6 6 0 0 1 72 46 H44 L36 54 V46 H30 A6 6 0 0 1 24 40 V24 A6 6 0 0 1 30 18 Z" />
      <path d="M88 30 H130 A6 6 0 0 1 136 36 V50 A6 6 0 0 1 130 56 H124 V63 L116 56 H88 A6 6 0 0 1 82 50 V36 A6 6 0 0 1 88 30 Z" />
      <path d="M36 32 H66" />
      <path d="M96 43 H100 M108 43 H112 M120 43 H124" style={Y} />
    </>
  ),
  // Three weeks to return the form: a calendar page with a ringed date
  calendar: (
    <>
      <rect x="28" y="22" width="104" height="88" rx="8" />
      <path d="M28 44 H132" />
      <path d="M52 14 V30 M108 14 V30" />
      <path d="M44 60 H52 M66 60 H74 M88 60 H96 M110 60 H118 M44 76 H52 M66 76 H74 M88 76 H96 M44 92 H52 M66 92 H74" />
      <circle cx="114" cy="84" r="12" style={Y} />
      <path d="M110 84 L113 87 L119 80" />
    </>
  ),
  // Review: a page under a magnifying glass
  review: (
    <>
      <path d="M34 14 H90 L108 32 V106 H34 Z" />
      <path d="M90 14 V32 H108" />
      <path d="M46 40 H78 M46 52 H92 M46 64 H70" />
      <circle cx="96" cy="78" r="20" />
      <path d="M110 92 L132 112" />
      <path d="M86 70 A12 12 0 0 1 98 66" style={Y} />
    </>
  ),
  // The decision: a stamp lifting off a page it has just marked
  stamp: (
    <>
      <path d="M26 62 H134 V110 H26 Z" />
      <circle cx="80" cy="88" r="16" />
      <path d="M72 88 L78 94 L90 81" />
      <path d="M66 46 H94 L98 54 H62 Z" />
      <path d="M74 46 V30 A6 6 0 0 1 86 30 V46" />
      <circle cx="80" cy="20" r="8" />
      <path d="M48 80 L40 76 M48 96 L40 100 M112 80 L120 76 M112 96 L120 100" style={Y} />
    </>
  ),
  // Membership: two hands meeting
  handshake: (
    <>
      <path d="M10 52 H34 L54 42 C60 39 66 40 70 44 L86 58" />
      <path d="M150 52 H126 L110 46 C104 44 98 45 93 49 L70 68 C66 72 66 77 70 80 C74 83 79 82 82 79 L92 70" />
      <path d="M34 52 V84 H44 L66 100 C70 103 75 102 77 98 C79 102 85 103 88 99 C92 101 97 99 98 94 C102 95 106 92 106 88 C110 88 113 84 111 80 L96 66" />
      <path d="M126 52 V84 H116" />
      <path d="M77 98 L68 88 M88 99 L78 86 M98 94 L88 80" />
      <path d="M58 18 L62 28 M80 12 V24 M102 18 L98 28" style={Y} />
    </>
  ),
};

export function Illustration({ name, className }: { name: IllustrationName; className?: string }) {
  return (
    <svg
      viewBox="0 0 160 120"
      aria-hidden="true"
      focusable="false"
      data-draw
      className={cn('text-primary', className)}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {art[name]}
    </svg>
  );
}
