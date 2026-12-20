import Link from 'next/link';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';

export type Crumb = { label: string; href?: string };

/**
 * PageHeader: the page's one <h1>. `display` size on Home, `title-lg` elsewhere; one muted line under it;
 * actions on the right (they wrap under the title on phones). Breadcrumb on detail pages only.
 */
export function PageHeader({ title, line, actions, crumbs, display, className }: {
  title: React.ReactNode;
  line?: React.ReactNode;
  actions?: React.ReactNode;
  crumbs?: Crumb[];
  display?: boolean;
  className?: string;
}) {
  return (
    <header className={cn('mb-6 flex flex-col gap-4 min-[48rem]:mb-8 min-[48rem]:flex-row min-[48rem]:items-end min-[48rem]:justify-between', className)}>
      <div className="flex min-w-0 flex-col gap-1.5">
        {crumbs && crumbs.length > 0 && (
          <nav aria-label="Breadcrumb">
            <ol className="flex flex-wrap items-center gap-1 text-bo-small text-bo-ink-muted">
              {crumbs.map((c, i) => (
                <li key={`${c.label}-${i}`} className="flex items-center gap-1">
                  {i > 0 && <Icon name="chevron_right" size={16} />}
                  {c.href ? <Link href={c.href} className="inline-flex min-h-11 items-center hover:text-bo-ink hover:underline">{c.label}</Link> : <span aria-current="page">{c.label}</span>}
                </li>
              ))}
            </ol>
          </nav>
        )}
        <h1 className={cn('break-words text-bo-ink', display ? 'text-bo-display' : 'text-bo-title-lg')}>{title}</h1>
        {line && <div className="max-w-[70ch] text-bo-body text-bo-ink-muted">{line}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
