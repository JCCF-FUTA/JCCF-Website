/**
 * Form fields: a label above, the control, a hint under it. Inputs sit on `surface-muted` at rest with a
 * `line-strong` border, `radius-md`, at least 44px tall; the focus ring comes from backoffice.css.
 * Plain components: usable from server and client components alike.
 */
export const inputClass =
  'w-full min-h-11 rounded-bo-md border border-bo-line-strong bg-bo-surface-muted px-4 py-2.5 text-bo-body text-bo-ink placeholder:text-bo-ink-muted transition-colors bo-ease focus:bg-bo-surface disabled:opacity-60';

export function Field({ label, hint, required, children }: { label: string; hint?: React.ReactNode; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-bo-nav font-semibold text-bo-ink">{label}{required && <span className="text-bo-brand-strong" aria-hidden="true"> *</span>}</span>
      {children}
      {hint && <span className="text-bo-small text-bo-ink-muted">{hint}</span>}
    </label>
  );
}

/** A group of fields in a card, with a heading (a fieldset, so screen readers hear the group name). */
export function FieldGroup({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-5 rounded-bo-xl border border-bo-line bg-bo-surface p-5 shadow-bo-card min-[48rem]:p-6">
      <legend className="sr-only">{title}</legend>
      <div>
        <h2 className="text-bo-title-lg text-bo-ink">{title}</h2>
        {intro && <p className="text-bo-body text-bo-ink-muted">{intro}</p>}
      </div>
      {children}
    </fieldset>
  );
}

export function FormErrors({ errors }: { errors?: string[] }) {
  if (!errors?.length) return null;
  return (
    <div role="alert" className="rounded-bo-md bg-bo-danger-tint p-4 text-bo-body text-bo-ink">
      <p className="text-bo-body-strong text-bo-danger">Not saved yet:</p>
      <ul className="mt-1 list-disc pl-5">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
    </div>
  );
}
