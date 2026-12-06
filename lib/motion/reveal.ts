/**
 * Scroll reveals for every page (DESIGN §8: M2 reveal up, M5 image settle, M15 stagger).
 *
 * Runs on the page's <main> automatically, so every page gets the same motion without per-page code:
 * headings, paragraphs, quotes, figures, forms, cards and images rise 24–40px and fade in once as they
 * scroll into view; the items of a list or grid come in one after another (60–80ms apart) as each row arrives.
 *
 * Safety rules (ANTI-SLOP.md, DESIGN §8.4):
 *  - Only elements that start fully below the screen are touched. The hero, the LCP image and anything already
 *    on screen are never hidden, not even for a frame.
 *  - Without JavaScript, with prefers-reduced-motion, or if GSAP fails to load, nothing is ever hidden:
 *    the start state is set here, in JS, just before the trigger is created.
 *  - Transform and opacity only; each element animates once and then stays visible.
 *
 * Fine control in markup (see components/motion/Reveal.tsx):
 *  [data-reveal="up"]       this element is one block (its children don't animate separately)
 *  [data-reveal-stagger]    its children come in one after another
 *  [data-reveal="image"]    the <img> inside settles from a slight zoom while fading in
 *  [data-no-reveal]         leave this element and everything inside it alone
 */

/** Elements the reveal looks at, in document order. Outer matches win over anything inside them. */
const CANDIDATES = [
  '[data-reveal]', '[data-reveal-stagger]',
  'h2', 'h3', 'h4', 'p', 'blockquote', 'figure', 'form', 'table', 'article', 'img',
  'ul', 'ol', 'dl',
].join(',');

/** Containers whose children reveal one after another. */
const GROUP = 'ul, ol, dl, [data-reveal-stagger]';

/** Never animate inside these. */
const SKIP = [
  '[data-no-reveal]', '[data-hero-item]', '[data-hero-bg]', '[data-parallax]', '[data-pin]',
  'dialog', '[aria-hidden="true"]', 'nav[aria-label="Breadcrumb"]',
].join(',');

type Gsap = typeof import('gsap').gsap;
type ST = typeof import('gsap/ScrollTrigger').ScrollTrigger;

export function setupReveals(gsap: Gsap, ScrollTrigger: ST, { rise, root = document.querySelector('main') }: { rise: number; root?: Element | null }) {
  if (!root) return () => {};
  const fold = window.innerHeight;
  const chosen = new Set<Element>();
  const targets: HTMLElement[] = [];
  const images = new Set<Element>();

  const insideChosen = (el: Element) => {
    for (let p = el.parentElement; p && p !== root; p = p.parentElement) if (chosen.has(p)) return true;
    return false;
  };
  const shown = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const below = (el: Element) => el.getBoundingClientRect().top > fold;

  root.querySelectorAll<HTMLElement>(CANDIDATES).forEach((el) => {
    if (insideChosen(el) || el.closest(SKIP) || !shown(el)) return;
    const isImageFrame = el.matches('[data-reveal="image"]');
    const isGroup = !isImageFrame && el.matches(GROUP) && el.children.length > 1;

    if (isGroup) {
      chosen.add(el);
      for (const kid of Array.from(el.children) as HTMLElement[]) if (shown(kid) && below(kid)) targets.push(kid);
      return;
    }
    if (!below(el)) {
      // On screen at load: leave it as it is, but don't pick through its insides either.
      if (!el.matches('ul, ol, dl')) chosen.add(el);
      return;
    }
    chosen.add(el);
    if (isImageFrame) {
      const img = el.querySelector('img');
      if (img) { images.add(img); targets.push(img); }
      return;
    }
    if (el.tagName === 'IMG') images.add(el);
    targets.push(el);
  });

  if (!targets.length) return () => {};

  gsap.set(targets, {
    transition: 'none', // CSS hover transitions would otherwise smear the tween
    opacity: 0,
    y: (_: number, el: Element) => (images.has(el) ? 0 : rise),
    scale: (_: number, el: Element) => (images.has(el) ? 1.06 : 1),
  });

  const triggers = ScrollTrigger.batch(targets, {
    start: 'clamp(top 90%)', // clamp: elements at the very end of the page still trigger
    once: true,
    interval: 0.1,
    batchMax: 8,
    onEnter: (els) => gsap.to(els, {
      opacity: 1, y: 0, scale: 1, duration: 0.7, ease: 'emphasizedDecel', stagger: 0.07, overwrite: true,
      clearProps: 'opacity,transform,transition',
    }),
  });

  // Content can move up into view without scrolling (a search narrows a list, an accordion closes):
  // re-measure so those elements trigger too.
  let t = 0;
  const ro = new ResizeObserver(() => { window.clearTimeout(t); t = window.setTimeout(() => ScrollTrigger.refresh(), 150); });
  ro.observe(root);

  return () => {
    ro.disconnect();
    window.clearTimeout(t);
    triggers.forEach((st) => st.kill());
    gsap.set(targets, { clearProps: 'opacity,transform,transition' });
  };
}
