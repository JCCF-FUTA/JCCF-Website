/**
 * Stroke draw for line illustrations (`<svg data-draw>`, e.g. components/join/Illustration.tsx).
 * Each stroke draws itself in once, when the drawing scrolls into view. Same safety rules as the reveals
 * (lib/motion/reveal.ts): called only inside the no-reduced-motion contexts, the hidden start state is set
 * here in JS, and drawings already on screen at load are left alone, so no-JS, reduced-motion and
 * above-the-fold visitors always see the finished drawing.
 */
type Gsap = typeof import('gsap').gsap;
type ST = typeof import('gsap/ScrollTrigger').ScrollTrigger;

export function setupDraws(gsap: Gsap, ScrollTrigger: ST, root: Element | null = document.querySelector('main')) {
  if (!root) return () => {};
  const fold = window.innerHeight;
  const triggers: ReturnType<ST["create"]>[] = [];
  const touched: SVGGeometryElement[] = [];

  root.querySelectorAll<SVGSVGElement>('svg[data-draw]').forEach((svg) => {
    if (!svg.getClientRects().length || svg.getBoundingClientRect().top <= fold) return;
    const strokes = Array.from(svg.querySelectorAll<SVGGeometryElement>('path, line, polyline, circle, ellipse, rect'))
      .filter((el) => typeof el.getTotalLength === 'function');
    const lengths = strokes.map((el) => { try { return el.getTotalLength(); } catch { return 0; } });
    if (!strokes.length || lengths.some((l) => !l)) return;
    strokes.forEach((el, i) => gsap.set(el, { strokeDasharray: lengths[i] + 1, strokeDashoffset: lengths[i] + 1 }));
    touched.push(...strokes);
    triggers.push(ScrollTrigger.create({
      trigger: svg,
      start: 'clamp(top 85%)',
      once: true,
      onEnter: () => gsap.to(strokes, {
        strokeDashoffset: 0, duration: 1.1, ease: 'emphasizedDecel', stagger: 0.06,
        clearProps: 'strokeDasharray,strokeDashoffset',
      }),
    }));
  });

  return () => {
    triggers.forEach((t) => t.kill());
    gsap.set(touched, { clearProps: 'strokeDasharray,strokeDashoffset' });
  };
}
