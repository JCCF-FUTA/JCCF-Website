/**
 * The back office component set (DESIGN-BACKOFFICE.md › Components). Back office pages are built from
 * these, and only these. Tokens only: no raw colours, pixel radii or ad-hoc shadows.
 */
export { Button, buttonClass, type ButtonVariant } from './Button';
export { Card } from './Card';
export { StatCard } from './StatCard';
export { StatusChip, toneFor, type ChipTone } from './StatusChip';
export { NeedsYouList, needMeta } from './NeedsYouList';
export { DataTable, type Column } from './DataTable';
export { LiveSwitch, type LiveSwitchState } from './LiveSwitch';
export { PageHeader, type Crumb } from './PageHeader';
export { Tabs, type TabItem } from './Tabs';
export { EmptyState } from './EmptyState';
export { ConfirmDialog, ConfirmButton } from './ConfirmDialog';
export { Drawer } from './Drawer';
export { Toast } from './Toast';
export { StripeBar } from './StripeBar';
export { Notice, type NoticeTone } from './Notice';
export { RowMenu } from './RowMenu';
export { Field, FieldGroup, FormErrors, inputClass } from './Field';
