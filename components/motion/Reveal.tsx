import type { ComponentPropsWithoutRef, ElementType } from 'react';

type Variant = 'up' | 'stagger' | 'image' | 'none';

type RevealProps<T extends ElementType> = {
  as?: T;
  /**
   * up: the element reveals as one block · stagger: its children come in one after another ·
   * image: the <img> inside settles from a slight zoom · none: leave it (and everything in it) still.
   * Everything in <main> already reveals automatically; use this only to group or opt out.
   */
  variant?: Variant;
} & Omit<ComponentPropsWithoutRef<T>, 'as'>;

const ATTR: Record<Variant, Record<string, string>> = {
  up: { 'data-reveal': 'up' },
  image: { 'data-reveal': 'image' },
  stagger: { 'data-reveal-stagger': '' },
  none: { 'data-no-reveal': '' },
};

/**
 * Scroll reveal marker (DESIGN §8, lib/motion/reveal.ts). Renders plain markup with a data attribute,
 * so it works in server components, and the content is fully visible without JavaScript.
 */
export function Reveal<T extends ElementType = 'div'>({ as, variant = 'up', ...rest }: RevealProps<T>) {
  const Tag = (as ?? 'div') as ElementType;
  return <Tag {...ATTR[variant]} {...rest} />;
}
