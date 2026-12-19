'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { BODY_MAX, BODY_MIN, CONSENT_TEXT } from '@/lib/testimonies';
import { Checkbox, FormAlert, PrivacyNote, SelectField, TextArea, TextField } from './Fields';
import { Turnstile } from './Turnstile';
import { useSubmit } from './useSubmit';

/**
 * "Share your testimony". Name (or anonymous), programme, the testimony, a private email or phone, consent
 * to share, and the spam check. `programme`: the slug to pre-select (from a past programme's page).
 */
export function TestimonyForm({ programmes, programme = '' }: { programmes: { slug: string; title: string }[]; programme?: string }) {
  const [name, setName] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const [prog, setProg] = useState(programmes.some((p) => p.slug === programme) ? programme : '');
  const [other, setOther] = useState('');
  const [body, setBody] = useState('');
  const [contact, setContact] = useState('');
  const [consent, setConsent] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const { state, error, fieldErrors, submit, resetKey } = useSubmit('/api/testimonies');

  if (state === 'success') {
    return (
      <div role="status" className="flex flex-col items-center gap-4 rounded-2xl bg-surface-container-low p-8 text-center">
        <span className="inline-flex size-16 items-center justify-center rounded-full bg-primary-container text-on-primary-container"><Icon name="check_circle" filled size={40} /></span>
        <h3 className="type-headline text-headline-md">Thank you!</h3>
        <p className="max-w-[44ch] text-body-lg text-on-surface-variant">We’ll read it and share it once it’s approved.</p>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); submit({ name, anonymous, programme: prog, programmeOther: other, body, contact, consent, token }); }}
      className="flex flex-col gap-5"
      noValidate
    >
      <div className="flex flex-col gap-3">
        <TextField label="Your name" helper="We won’t show it if you choose to stay anonymous." required={!anonymous} autoComplete="name" value={anonymous ? '' : name} disabled={anonymous} onChange={(e) => setName(e.target.value)} error={fieldErrors.name} />
        <Checkbox label="Keep me anonymous" description="We’ll show it as from “A JCCF member”." checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} />
      </div>
      <SelectField label="Programme" value={prog} onChange={(e) => setProg(e.target.value)}>
        <option value="">Not about a programme</option>
        {programmes.map((p) => <option key={p.slug} value={p.slug}>{p.title}</option>)}
        <option value="other">Other</option>
      </SelectField>
      {prog === 'other' && <TextField label="Which programme or event?" required maxLength={120} value={other} onChange={(e) => setOther(e.target.value)} error={fieldErrors.programmeOther} />}
      <TextArea label="Your testimony" required rows={7} maxLength={BODY_MAX} value={body} onChange={(e) => setBody(e.target.value)} error={fieldErrors.body} helper={`What God did. At least ${BODY_MIN} characters.`} />
      <TextField label="Email or phone" required value={contact} onChange={(e) => setContact(e.target.value)} error={fieldErrors.contact} helper="Private: never shown. Only the executives see it, to follow up." />
      <div>
        <Checkbox label={CONSENT_TEXT} checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
        {fieldErrors.consent && <p className="mt-1 pl-9 text-body-sm text-error">{fieldErrors.consent}</p>}
      </div>
      {/* In the 24px-padded card on /testimonies: on phones the check may use that padding (300px minimum). */}
      <Turnstile action="testimony" onToken={setToken} resetKey={resetKey} className="max-medium:-mx-6 max-medium:w-[calc(100%+3rem)] max-medium:max-w-none" />
      {error && <FormAlert>{error}</FormAlert>}
      <div className="flex flex-col gap-4 medium:flex-row medium:items-center medium:justify-between">
        <PrivacyNote>The executives read every testimony before it goes on the site.</PrivacyNote>
        <Button type="submit" size="lg" loading={state === 'submitting'} icon="send" className="shrink-0">Send testimony</Button>
      </div>
    </form>
  );
}
