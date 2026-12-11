import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import { BackButton } from './BackButton';

export type Crumb = { label: string; href?: string; current?: boolean };

/**
 * Back and the breadcrumb on one row, at the top of a stage hero. A page that shows this hides the site-wide
 * Back under the header (globals.css: `body:has([data-crumbs])`), so there is one Back per page.
 * `back={false}`: the breadcrumb only, and the site-wide Back under the header stays (programme pages, whose
 * breadcrumb sits below the flyer on phones).
 */
export function Crumbs({ items, style, back = true }: { items: Crumb[]; style?: React.CSSProperties; back?: boolean }) {
  return (
    <div data-crumbs={back ? '' : undefined} data-hero-item style={style} className="flex flex-wrap items-center gap-x-3">
      {back && (
        <>
          <BackButton tone="stage" />
          <span aria-hidden="true" className="h-5 w-px bg-white/25" />
        </>
      )}
      <nav aria-label="Breadcrumb">
        <ol className="flex items-center gap-1.5 text-label-md font-semibold uppercase text-on-stage-variant">
          {items.map((c, i) => (
            <li key={i} className="flex items-center gap-1.5">
              {i > 0 && <span aria-hidden="true"><Icon name="arrow_forward" size={16} /></span>}
              {c.href ? (
                <Link href={c.href} className="inline-flex min-h-12 items-center hover:text-on-stage">{c.label}</Link>
              ) : (
                <span aria-current={c.current ? 'page' : undefined} className="text-on-stage">{c.label}</span>
              )}
            </li>
          ))}
        </ol>
      </nav>
    </div>
  );
}
