import { Button } from '@/components/backoffice/ui/Button';
import { Card } from '@/components/backoffice/ui/Card';
import { EmptyState } from '@/components/backoffice/ui/EmptyState';
import { Notice as BoNotice } from '@/components/backoffice/ui/Notice';
import { PageHeader } from '@/components/backoffice/ui/PageHeader';
import { StatusChip } from '@/components/backoffice/ui/StatusChip';

/**
 * The names older back office pages use, kept so their imports keep working. Each one is the design-system
 * component (components/backoffice/ui) under its old name and props. New code imports the components
 * directly.
 */

export function PageTitle({ title, intro, actions }: { title: string; intro?: React.ReactNode; actions?: React.ReactNode }) {
  return <PageHeader title={title} line={intro} actions={actions} />;
}

export function Notice({ tone = 'info', title, children, className }: { tone?: 'info' | 'warn' | 'error' | 'success'; title?: string; children?: React.ReactNode; className?: string }) {
  return <BoNotice tone={tone} title={title} className={className}>{children}</BoNotice>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <EmptyState>{children}</EmptyState>;
}

const VARIANT = { filled: 'primary', outlined: 'secondary', text: 'text', danger: 'danger' } as const;

/** Pill button. `href` makes it a link. filled → primary, outlined → secondary, text, danger. */
export function AdminButton({ href, icon, children, variant = 'filled', type = 'submit', className, external, ...rest }: {
  href?: string;
  icon?: string;
  children: React.ReactNode;
  variant?: 'filled' | 'outlined' | 'text' | 'danger';
  type?: 'submit' | 'button';
  className?: string;
  external?: boolean;
} & Omit<React.ComponentProps<'button'>, 'type' | 'className' | 'children'>) {
  if (href) return <Button href={href} external={external} icon={icon} variant={VARIANT[variant]} className={className}>{children}</Button>;
  return <Button type={type} icon={icon} variant={VARIANT[variant]} className={className} {...rest}>{children}</Button>;
}

const TONE = { ok: 'success', off: 'muted', warn: 'warning', neutral: 'info', danger: 'danger' } as const;

export function StatusPill({ tone, children }: { tone: 'ok' | 'off' | 'warn' | 'neutral' | 'danger'; children: React.ReactNode }) {
  return <StatusChip tone={TONE[tone]}>{children}</StatusChip>;
}

export function Panel({ title, action, children, className, id }: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string; /** An anchor (System's #services, #keys, #sending). */ id?: string }) {
  const card = <Card title={title} titleId={id ? `${id}-title` : undefined} actions={action} className={className}>{children}</Card>;
  return id ? <div id={id} className="scroll-mt-6">{card}</div> : card;
}
