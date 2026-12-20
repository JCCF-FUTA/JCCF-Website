import { cn } from '@/lib/cn';

/**
 * Card: the white rounded box on the warm grey ground. 1px `line`, `radius-xl`, `shadow-card`; padding 20
 * on phones and 24 from 768px. The optional header has the title (`title-lg`) and actions on the right.
 * Never put a card inside a card: use spacing or `surface-muted` for an inner panel.
 */
export function Card({ title, titleId, actions, children, className, as: Tag = 'section', muted }: {
  title?: React.ReactNode;
  titleId?: string;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'article' | 'fieldset';
  /** An inner panel inside a card or page section: `surface-muted`, no border or shadow. */
  muted?: boolean;
}) {
  return (
    <Tag
      aria-labelledby={title && titleId ? titleId : undefined}
      className={cn(
        'min-w-0 rounded-bo-xl p-5 min-[48rem]:p-6',
        muted ? 'bg-bo-surface-muted' : 'border border-bo-line bg-bo-surface shadow-bo-card',
        className,
      )}
    >
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title && <h2 id={titleId} className="min-w-0 text-bo-title-lg text-bo-ink">{title}</h2>}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </Tag>
  );
}
