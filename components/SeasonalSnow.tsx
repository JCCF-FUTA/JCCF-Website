'use client';

import { useEffect, useState } from 'react';
import { inSeason, lagosDateParts, SEASONS } from '@/lib/seasons';

const ENABLE_SEASONAL_SNOW = true;
const TARGET_SELECTOR = '[data-snow]';
const COLUMN_WIDTH = 5;

type Flake = {
  x: number;
  y: number;
  radius: number;
  speed: number;
  sway: number;
  phase: number;
  opacity: number;
};

type Debris = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
};

type Pile = {
  element: HTMLElement;
  heights: Float32Array;
  cap: number;
};

type Surface = {
  pile: Pile;
  left: number;
  right: number;
  top: number;
  columns: number;
};

function currentSnowSeason() {
  const date = lagosDateParts().date;
  return inSeason(date, SEASONS.snow.start, SEASONS.snow.end);
}

function createFlake(width: number, height: number, startAnywhere: boolean): Flake {
  const radius = 1 + Math.random() * 2;
  return {
    x: Math.random() * width,
    y: startAnywhere ? Math.random() * height : -radius,
    radius,
    speed: 18 + radius * 25,
    sway: 3 + Math.random() * 8,
    phase: Math.random() * Math.PI * 2,
    opacity: 0.3 + ((radius - 1) / 2) * 0.5,
  };
}

function surfaceRect(element: HTMLElement): DOMRect {
  if (element.dataset.snow === 'heading') {
    const elementRect = element.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(element);
    const rects = Array.from(range.getClientRects()).filter((rect) => rect.width > 0 && rect.height > 0);
    if (rects.length) {
      const firstLineTop = Math.min(...rects.map((rect) => rect.top));
      const firstLine = rects.filter((rect) => Math.abs(rect.top - firstLineTop) < 2);
      const left = Math.min(...firstLine.map((rect) => rect.left));
      const right = Math.max(...firstLine.map((rect) => rect.right));
      return new DOMRect(left, elementRect.top, right - left, elementRect.height);
    }
  }
  return element.getBoundingClientRect();
}

function targetCap(element: HTMLElement) {
  return element.dataset.snow === 'button' ? 6 : 12;
}

export function SeasonalSnow() {
  const [season, setSeason] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(motion.matches);
    const updateSeason = () => setSeason(ENABLE_SEASONAL_SNOW && currentSnowSeason());
    sync();
    updateSeason();
    motion.addEventListener('change', sync);
    const seasonTimer = window.setInterval(updateSeason, 60_000);
    return () => {
      motion.removeEventListener('change', sync);
      window.clearInterval(seasonTimer);
    };
  }, []);

  useEffect(() => {
    if (!season || reducedMotion) return;

    const canvas = document.querySelector<HTMLCanvasElement>('[data-seasonal-snow-canvas]');
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    let width = 0;
    let height = 0;
    let pixelRatio = 1;
    let animationFrame = 0;
    let previousTime = 0;
    let flakes: Flake[] = [];
    const debris: Debris[] = [];
    const piles = new Map<HTMLElement, Pile>();
    const visible = new Set<HTMLElement>();
    let surfaces: Surface[] = [];

    const resetCanvas = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      const count = width < 600 ? 35 : 80;
      while (flakes.length < count) flakes.push(createFlake(width, height, true));
      flakes.length = count;
    };

    const resizePile = (pile: Pile, newWidth: number) => {
      const count = Math.max(1, Math.ceil(newWidth / COLUMN_WIDTH));
      if (pile.heights.length === count) return;
      const previous = pile.heights;
      const next = new Float32Array(count);
      for (let index = 0; index < count; index++) {
        const position = count < 2 ? 0 : (index / (count - 1)) * Math.max(0, previous.length - 1);
        const low = Math.floor(position);
        const high = Math.min(previous.length - 1, low + 1);
        const fraction = position - low;
        next[index] = (previous[low] ?? 0) * (1 - fraction) + (previous[high] ?? 0) * fraction;
      }
      pile.heights = next;
    };

    const registerTargets = () => {
      const found = new Set(document.querySelectorAll<HTMLElement>(TARGET_SELECTOR));
      for (const [element] of piles) {
        if (found.has(element)) continue;
        intersectionObserver.unobserve(element);
        resizeObserver.unobserve(element);
        visible.delete(element);
        piles.delete(element);
      }
      for (const element of found) {
        if (piles.has(element)) continue;
        const pile: Pile = { element, heights: new Float32Array(1), cap: targetCap(element) };
        piles.set(element, pile);
        intersectionObserver.observe(element);
        resizeObserver.observe(element);
      }
    };

    const intersectionObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const element = entry.target as HTMLElement;
        if (entry.isIntersecting) visible.add(element);
        else visible.delete(element);
      }
    });
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const pile = piles.get(entry.target as HTMLElement);
        if (pile) resizePile(pile, entry.contentRect.width);
      }
    });
    const mutationObserver = new MutationObserver(registerTargets);

    const measureSurfaces = () => {
      const measured: Surface[] = [];
      for (const element of visible) {
        const pile = piles.get(element);
        if (!pile || element.closest('[aria-hidden="true"], [inert]')) continue;
        pile.cap = targetCap(element);
        const rect = surfaceRect(element);
        if (rect.width <= 0 || rect.bottom < 0 || rect.top > height) continue;
        resizePile(pile, rect.width);
        measured.push({ pile, left: rect.left, right: rect.right, top: rect.top, columns: pile.heights.length });
      }
      surfaces = measured;
    };

    const pileHeight = (surface: Surface, x: number) => {
      const index = Math.max(0, Math.min(surface.columns - 1, Math.floor((x - surface.left) / (surface.right - surface.left) * surface.columns)));
      return surface.pile.heights[index] ?? 0;
    };

    const addSnow = (surface: Surface, x: number, amount: number) => {
      const pile = surface.pile;
      const center = Math.max(0, Math.min(surface.columns - 1, Math.floor((x - surface.left) / (surface.right - surface.left) * surface.columns)));
      for (let offset = -2; offset <= 2; offset++) {
        const index = center + offset;
        if (index < 0 || index >= surface.columns) continue;
        const weight = 1 - Math.abs(offset) / 3;
        pile.heights[index] = Math.min(pile.cap, pile.heights[index] + amount * weight * 0.72);
      }
    };

    const brush = (x: number, y: number) => {
      for (const surface of surfaces) {
        if (x < surface.left - 25 || x > surface.right + 25) continue;
        const touchedX = Math.max(surface.left, Math.min(surface.right, x));
        const localHeight = pileHeight(surface, touchedX);
        const topOfPile = surface.top - localHeight;
        if (localHeight <= 0 || y < topOfPile - 25 || y > surface.top + 25) continue;
        const first = Math.max(0, Math.floor((x - 25 - surface.left) / (surface.right - surface.left) * surface.columns));
        const last = Math.min(surface.columns - 1, Math.ceil((x + 25 - surface.left) / (surface.right - surface.left) * surface.columns));
        for (let index = first; index <= last; index++) {
          const columnX = surface.left + ((index + 0.5) / surface.columns) * (surface.right - surface.left);
          const distance = Math.hypot(columnX - x, Math.max(0, y - (surface.top - surface.pile.heights[index])));
          if (distance >= 25 || surface.pile.heights[index] <= 0.2) continue;
          const removed = Math.min(surface.pile.heights[index], (1 - distance / 25) * 2.4);
          surface.pile.heights[index] -= removed;
          if (debris.length < 100 && Math.random() < 0.35) {
            debris.push({
              x: columnX,
              y: surface.top - surface.pile.heights[index],
              vx: (Math.random() - 0.5) * 70,
              vy: 25 + Math.random() * 75,
              radius: 1 + Math.random() * 1.5,
              life: 0.7 + Math.random() * 0.5,
              maxLife: 1.2,
            });
          }
        }
      }
    };

    const drawPile = (surface: Surface) => {
      const { pile, left, right, top, columns } = surface;
      if (right <= left || !pile.heights.some((value) => value > 0.1)) return;
      context.beginPath();
      context.moveTo(left, top);
      for (let index = 0; index < columns; index++) {
        const x = left + ((index + 0.5) / columns) * (right - left);
        context.lineTo(x, top - pile.heights[index]);
      }
      context.lineTo(right, top);
      context.closePath();
      context.fillStyle = 'rgba(232, 241, 248, 0.96)';
      context.shadowColor = 'rgba(76, 105, 126, 0.28)';
      context.shadowBlur = 4;
      context.shadowOffsetY = 1;
      context.fill();
      context.shadowColor = 'transparent';
      context.shadowBlur = 0;
      context.shadowOffsetY = 0;
    };

    const draw = (time: number) => {
      if (document.hidden) {
        animationFrame = 0;
        return;
      }
      const delta = Math.min(0.05, Math.max(0, (time - (previousTime || time)) / 1000));
      previousTime = time;
      context.clearRect(0, 0, width, height);
      measureSurfaces();

      for (const flake of flakes) {
        const previousY = flake.y;
        flake.y += flake.speed * delta;
        flake.x += (Math.sin(time * 0.001 + flake.phase) * flake.sway) * delta;
        if (flake.x < -flake.radius) flake.x = width + flake.radius;
        else if (flake.x > width + flake.radius) flake.x = -flake.radius;

        let landed = false;
        for (const surface of surfaces) {
          if (flake.x < surface.left || flake.x > surface.right) continue;
          const pileTop = surface.top - pileHeight(surface, flake.x);
          if (previousY + flake.radius <= pileTop && flake.y + flake.radius >= pileTop) {
            addSnow(surface, flake.x, flake.radius * 0.42);
            flake.y = -flake.radius;
            flake.x = Math.random() * width;
            landed = true;
            break;
          }
        }
        if (!landed && flake.y - flake.radius > height) {
          flake.y = -flake.radius;
          flake.x = Math.random() * width;
        }

        context.globalAlpha = flake.opacity;
        context.fillStyle = '#fff';
        context.beginPath();
        context.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
        context.fill();
      }

      context.globalAlpha = 1;
      for (const surface of surfaces) drawPile(surface);
      for (let index = debris.length - 1; index >= 0; index--) {
        const particle = debris[index];
        particle.life -= delta;
        if (particle.life <= 0 || particle.y > height + 10) {
          debris.splice(index, 1);
          continue;
        }
        particle.vy += 70 * delta;
        particle.x += particle.vx * delta;
        particle.y += particle.vy * delta;
        context.globalAlpha = Math.max(0, particle.life / particle.maxLife);
        context.fillStyle = '#eaf2f8';
        context.beginPath();
        context.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 1;
      animationFrame = requestAnimationFrame(draw);
    };

    const start = () => {
      if (!document.hidden && !animationFrame) animationFrame = requestAnimationFrame(draw);
    };
    const visibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(animationFrame);
        animationFrame = 0;
      } else start();
    };
    const onPointer = (event: PointerEvent) => brush(event.clientX, event.clientY);
    const onResize = () => resetCanvas();

    resetCanvas();
    registerTargets();
    mutationObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-snow'] });
    document.fonts?.ready.then(measureSurfaces);
    document.fonts?.addEventListener('loadingdone', measureSurfaces);
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('scroll', measureSurfaces, { passive: true, capture: true });
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('pointerdown', onPointer, { passive: true });
    document.addEventListener('visibilitychange', visibility);
    start();

    return () => {
      cancelAnimationFrame(animationFrame);
      intersectionObserver.disconnect();
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      document.fonts?.removeEventListener('loadingdone', measureSurfaces);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', measureSurfaces, true);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [season, reducedMotion]);

  if (!season || reducedMotion) return null;
  return <canvas data-seasonal-snow-canvas aria-hidden="true" className="seasonal-snow-canvas" />;
}
