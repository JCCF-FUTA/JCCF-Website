import Link from 'next/link';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';

/**
 * Button (DESIGN-BACKOFFICE.md › Components). Pill, at least 44px tall, `nav` type, focus ring from
 * backoffice.css. `href` makes it a link; `external` opens in a new tab.
 *
 * - primary: the ink pill, for the one main action of a section
 * - secondary: outline pill
 * - brand: red pill, only for the live switch and the one Home highlight
 * - on-brand: white pill on a brand card
 * - text: brand-strong text, no fill
 * - icon: round, needs `aria-label`
 * - danger: outline in danger red (opens a confirm); danger-text: the same in a ⋯ menu; danger-solid: the confirm itself
 */
export type ButtonVariant = 'primary' | 'secondary' | 'brand' | 'on-brand' | 'text' | 'icon' | 'danger' | 'danger-text' | 'danger-solid';

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-bo-ink text-bo-on-ink hover:bg-bo-ink/85',
  secondary: 'border border-bo-line-strong bg-bo-surface text-bo-ink hover:bg-bo-surface-muted',
  brand: 'bg-bo-brand text-bo-on-brand hover:bg-bo-brand-strong',
  'on-brand': 'bg-bo-surface text-bo-ink hover:bg-bo-surface-muted',
  text: 'text-bo-brand-strong hover:bg-bo-brand-tint',
  icon: 'size-11 text-bo-ink hover:bg-bo-surface-muted',
  danger: 'border border-bo-danger bg-bo-surface text-bo-danger hover:bg-bo-danger-tint',
  'danger-text': 'text-bo-danger hover:bg-bo-danger-tint',
  'danger-solid': 'bg-bo-danger text-bo-surface hover:bg-bo-danger/85',
};

export function buttonClass(variant: ButtonVariant = 'primary', size: 'sm' | 'md' | 'lg' = 'md', className?: string) {
  return cn(
    'inline-flex shrink-0 items-center justify-center gap-2 rounded-bo-pill font-semibold transition-colors bo-ease',
    'disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50',
    // cn doesn't merge classes, so each property is set once: size and side padding depend on the variant.
    size === 'lg' ? 'min-h-14 text-bo-body-strong' : size === 'sm' ? 'min-h-11 text-left text-bo-nav leading-tight' : 'min-h-11 text-bo-nav',
    variant === 'icon' ? '' : variant === 'text' || variant === 'danger-text' || size === 'sm' ? 'px-3' : size === 'lg' ? 'px-6' : 'px-5',
    VARIANT[variant],
    className,
  );
}

type Common = {
  variant?: ButtonVariant;
  /** sm: tighter sides for pill grids on phones (still 44px tall). */
  size?: 'sm' | 'md' | 'lg';
  icon?: string;
  /** Show a spinner instead of the icon (a form is sending). */
  pending?: boolean;
  className?: string;
  children?: React.ReactNode;
};

type AsLink = Common & { href: string; external?: boolean; 'aria-label'?: string; title?: string; 'aria-current'?: 'page' | undefined };
type AsButton = Common & { href?: undefined } & Omit<React.ComponentProps<'button'>, 'className' | 'children'>;

export function Button(props: AsLink | AsButton) {
  const { variant = 'primary', size = 'md', icon, pending, className, children } = props;
  const cls = buttonClass(variant, size, className);
  const iconSize = size === 'lg' ? 24 : 20;
  const inner = (
    <>
      {pending ? <Icon name="progress_activity" size={iconSize} className="animate-spin" /> : icon && <Icon name={icon} size={iconSize} />}
      {children}
    </>
  );
  if (props.href !== undefined) {
    const { href, external, title } = props;
    const label = props['aria-label'];
    return external
      ? <a href={href} target="_blank" rel="noopener noreferrer" className={cls} aria-label={label} title={title}>{inner}{!label && <span className="sr-only"> (opens in a new tab)</span>}</a>
      : <Link href={href} className={cls} aria-label={label} title={title} aria-current={props['aria-current']}>{inner}</Link>;
  }
  const { variant: _v, size: _s, icon: _i, pending: _p, className: _c, children: _ch, type = 'submit', disabled, ...rest } = props;
  return <button type={type} className={cls} disabled={disabled || pending} {...rest}>{inner}</button>;
}
