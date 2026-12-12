'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { CATEGORIES, REACH_BY, categoryFromTopic, type CategoryId, type ReachBy } from '@/lib/contact/categories';
import { FormAlert, PrivacyNote, RadioGroup, SelectField, TextArea, TextField } from './Fields';
import { Turnstile } from './Turnstile';
import { useSubmit } from './useSubmit';

type Preset = { category: CategoryId; subject: string };

/**
 * Contact form. Links can preset it: /contact?topic=collaborations&subject=… picks the category and fills
 * the subject. The presets are read on the client (inside Suspense), so the page itself stays static.
 */
export function ContactForm() {
  return (
    <Suspense fallback={<Form preset={{ category: 'general', subject: '' }} />}>
      <FromLink />
    </Suspense>
  );
}

function FromLink() {
  const q = useSearchParams();
  const preset = { category: categoryFromTopic(q.get('topic')) ?? 'general', subject: (q.get('subject') ?? '').slice(0, 120) };
  return <Form key={`${preset.category}|${preset.subject}`} preset={preset} />;
}

function Form({ preset }: { preset: Preset }) {
  const [v, setV] = useState({ name: '', email: '', phone: '', category: preset.category, subject: preset.subject, organisation: '', message: '' });
  const [reachBy, setReachBy] = useState<ReachBy | ''>('');
  const [token, setToken] = useState<string | null>(null);
  const { state, error, fieldErrors, submit, resetKey } = useSubmit('/api/contact');
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });

  const counselling = v.category === 'counselling';
  const needsPhone = counselling && (reachBy === 'phone' || reachBy === 'whatsapp');
  const first = v.name.trim().split(' ')[0] || 'friend';

  if (state === 'success') {
    const how = REACH_BY.find((r) => r.id === reachBy)?.phrase ?? 'email';
    return (
      <div role="status" className="flex flex-col items-start gap-3 rounded-2xl bg-surface-container-low p-8">
        <Icon name="check_circle" filled size={40} className="text-primary" />
        <h2 className="type-headline text-headline-md">Message sent</h2>
        <p className="text-body-lg text-on-surface-variant">
          {counselling
            ? `Thank you, ${first}. Your message has reached the JCCF FUTA executives, and one of us will contact you by ${how} soon. You’re not alone.`
            : `Thank you, ${first}. We’ve received your message and will get back to you soon. A short confirmation is on its way to your email.`}
        </p>
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit({ ...v, organisation: v.category === 'collaborations' ? v.organisation : '', reachBy: counselling ? reachBy : '', token });
      }}
      className="flex flex-col gap-5"
    >
      <SelectField label="What is it about?" required value={v.category} onChange={set('category')}>
        {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
      </SelectField>

      {counselling && (
        <p className="flex items-start gap-3 rounded-xl bg-surface-container p-4 text-body-lg text-on-surface">
          <Icon name="lock" size={20} className="mt-0.5 shrink-0 text-primary" />
          <span>Your message is private. Only the executives handling it will see it. Emails we send about it carry your name only, never what you wrote.</span>
        </p>
      )}

      <div className="grid gap-5 medium:grid-cols-2">
        <TextField label="Your name" required autoComplete="name" value={v.name} onChange={set('name')} error={fieldErrors.name} />
        <TextField label="Email" required type="email" autoComplete="email" inputMode="email" value={v.email} onChange={set('email')} error={fieldErrors.email} />
      </div>

      {counselling && (
        <RadioGroup
          label="How should we reach you?"
          name="reachBy"
          required
          options={REACH_BY}
          value={reachBy}
          onChange={(id) => setReachBy(id as ReachBy)}
          error={fieldErrors.reachBy}
        />
      )}

      <div className="grid gap-5 medium:grid-cols-2">
        <TextField
          label={needsPhone ? 'Phone number' : 'Phone number (optional)'}
          required={needsPhone}
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          value={v.phone}
          onChange={set('phone')}
          error={fieldErrors.phone}
          helper={needsPhone ? (reachBy === 'whatsapp' ? 'The number you use on WhatsApp.' : 'The number we should call.') : undefined}
        />
        {v.category === 'collaborations' && (
          <TextField label="Organisation name (optional)" autoComplete="organization" value={v.organisation} onChange={set('organisation')} />
        )}
      </div>

      <TextField label="Subject" maxLength={120} value={v.subject} onChange={set('subject')} error={fieldErrors.subject} />
      <TextArea label="Message" required rows={6} maxLength={3000} value={v.message} onChange={set('message')} error={fieldErrors.message} />
      <Turnstile action="contact" onToken={setToken} resetKey={resetKey} />
      {error && <FormAlert>{error}</FormAlert>}
      <div className="flex flex-col gap-4 medium:flex-row medium:items-center medium:justify-between">
        <PrivacyNote>Read only by the JCCF FUTA executives. We never share your details.</PrivacyNote>
        <Button type="submit" size="lg" loading={state === 'submitting'} icon="mail" className="shrink-0">Send message</Button>
      </div>
    </form>
  );
}
