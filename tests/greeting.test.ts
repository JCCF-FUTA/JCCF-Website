import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brevoSend, fillPlaceholders, remainingPlaceholders } from '@/lib/newsletter/brevo-send';
import { getGreeting, greetingName, mergeGreetables, surnameOf, tidyFirstName } from '@/lib/newsletter/greeting';
import { nameParams } from '@/lib/newsletter/personalise';
import { fillParams, renderCampaign } from '@/lib/newsletter/render';
import { normaliseDraft } from '@/lib/newsletter/content';

// Step 1: "Dear Tolu". Names are never guessed from a full name.

test('a first name as typed: trimmed, 40 characters, capitalised only when all lower or all upper case', () => {
  assert.equal(tidyFirstName('  tolu '), 'Tolu');
  assert.equal(tidyFirstName('TOLU'), 'Tolu');
  assert.equal(tidyFirstName('DeBorah'), 'DeBorah');
  assert.equal(tidyFirstName('mary-Jane'), 'mary-Jane');
  assert.equal(tidyFirstName('x'.repeat(60))!.length, 40);
  assert.equal(tidyFirstName('   '), null);
  assert.equal(tidyFirstName('tolu@example.com'), null);
  assert.equal(tidyFirstName('{{params.x}}'), 'Params.x');
});

test('getGreeting: greeting_name, then first_name, then title + surname, then friend', () => {
  assert.equal(getGreeting({ greeting_name: 'Tolu', first_name: 'Ignored', full_name: 'Adeyemi Toluwani' }), 'Dear Tolu');
  assert.equal(getGreeting({ first_name: 'ada' }), 'Dear Ada');
  assert.equal(getGreeting({ title: 'Prof.', full_name: 'Emmanuel Olu Laseinde' }), 'Dear Prof. Laseinde');
  assert.equal(getGreeting({ title: 'Prof.', full_name: 'Laseinde, Emmanuel Olu' }), 'Dear Prof. Laseinde', 'surname marked with a comma');
  assert.equal(getGreeting({ title: 'Dr', full_name: 'LASEINDE Emmanuel Olu' }), 'Dear Dr Laseinde', 'surname marked in capitals');
  assert.equal(getGreeting({ title: 'Rev.', full_name: 'Prof. E. O. Laseinde' }), 'Dear Rev. Laseinde', 'initials skipped');
  // Never a guess: a full name alone, or a surname without a title, is "friend".
  assert.equal(getGreeting({ full_name: 'Adeyemi Tolu' }), 'Dear friend');
  assert.equal(getGreeting({ full_name: 'Tolu Adeyemi' }), 'Dear friend');
  assert.equal(getGreeting({ title: 'Mrs' }), 'Dear friend');
  assert.equal(getGreeting(null), 'Dear friend');
  assert.equal(surnameOf('Oyedeji John Oluwaseun'), 'Oluwaseun');
});

test('a subscriber row and a contact for one address are merged: the contact’s greeting name first', () => {
  const p = mergeGreetables({ greeting_name: null, title: 'Pastor', full_name: 'Ojo Samuel' }, { first_name: 'Sam', full_name: 'Samuel Ojo' });
  assert.equal(greetingName(p), 'Sam');
  assert.equal(greetingName(mergeGreetables({ title: 'Pastor', full_name: 'Samuel Ojo' }, { full_name: 'S. Ojo' })), 'Pastor Ojo');
  assert.deepEqual(nameParams({ full_name: 'Tolu Adeyemi' }), { first_name: 'friend', full_name: 'Tolu Adeyemi' });
  assert.deepEqual(nameParams({ first_name: 'Tolu', full_name: 'Adeyemi Tolu' }), { first_name: 'Tolu', full_name: 'Adeyemi Tolu' });
});

/** What reached Brevo in the last call. */
let sent: { subject: string; htmlContent: string; textContent: string; messageVersions: { subject: string; htmlContent: string; textContent: string }[] } | null = null;
const realFetch = globalThis.fetch;
function captureBrevo() {
  process.env.BREVO_API_KEY = 'test-key';
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    sent = JSON.parse(String(init.body));
    return Response.json({ messageIds: (sent!.messageVersions ?? []).map((_, i) => `<m${i}@test>`) }, { status: 201 });
  }) as typeof fetch;
}

test('no "{{" reaches Brevo: every person’s email is filled in before it is sent', async () => {
  captureBrevo();
  try {
    for (const template of ['newsletter', 'letter', 'announcement'] as const) {
      const d = normaliseDraft({
        template, subject: 'Hello [First name]', preheader: 'For [Full name]',
        content: {
          doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Dear [First name], someone typed {% if %} here.' }] }] },
          letter: { greeting: 'Dear [First name],' },
          announcement: { title: 'Prayer Walk', date: '12', weekday: 'Saturday', time: '6 AM', venue: 'South Gate' },
        },
      });
      const { html, text } = await renderCampaign(d);
      const res = await brevoSend({
        subject: d.subject, html, text,
        versions: [
          { email: 'tolu@example.com', params: { unsubscribe_url: 'https://www.jccffuta.org/unsubscribe?t=a', reason: 'You subscribed.', ...nameParams({ first_name: 'Tolu', full_name: 'Adeyemi Tolu' }) }, subject: 'Hello Tolu' },
          { email: 'prof@example.com', params: { unsubscribe_url: 'https://www.jccffuta.org/unsubscribe?t=b', reason: 'You subscribed.', ...nameParams({ title: 'Prof.', full_name: 'E. O. Laseinde' }) } },
        ],
      });
      assert.equal(res.ok, true, `${template}: ${res.ok ? '' : res.error}`);
      for (const m of [sent!, ...sent!.messageVersions]) {
        for (const part of [m.subject, m.htmlContent, m.textContent]) assert.doesNotMatch(part, /\{\{/, `${template}: ${part.slice(0, 80)}`);
      }
      assert.match(sent!.messageVersions[0].htmlContent, /Tolu/);
      assert.match(sent!.messageVersions[0].htmlContent, /unsubscribe\?t=a/);
      assert.match(sent!.messageVersions[1].htmlContent, /unsubscribe\?t=b/);
      if (template !== 'announcement') assert.match(sent!.messageVersions[1].textContent, /Prof\. Laseinde/);
      // The preview fill (backoffice) leaves nothing behind either.
      assert.doesNotMatch(fillParams(html, { unsubscribe_url: 'u', reason: 'r', first_name: 'f', full_name: 'n' }), /\{\{/);
    }
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a send that would still contain a placeholder is refused, not sent', async () => {
  captureBrevo();
  sent = null;
  try {
    const res = await brevoSend({
      subject: 'Hi', html: '<p>{{ missing_tag }}</p>', text: 'x',
      templateKey: 'bad-template',
      versions: [{ email: 'a@example.com', params: {}, recipientId: 'contact-1' }],
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.match(res.error, /bad-template/);
      assert.match(res.error, /missing_tag/);
      assert.match(res.error, /contact-1/);
      assert.doesNotMatch(res.error, /a@example\.com/);
    }
    assert.equal(sent, null);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('spaced and params merge tags are refused before Brevo when they have no value', async () => {
  captureBrevo();
  sent = null;
  try {
    const res = await brevoSend({
      subject: 'Hello { {missing} }',
      html: '<p>{{params.bad}}</p>',
      text: 'Hello',
      templateKey: 'newsletter:test',
      versions: [{ email: 'a@example.com', params: {}, recipientId: 'recipient-test-1' }],
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.match(res.error, /missing/);
      assert.match(res.error, /params\.bad/);
      assert.match(res.error, /newsletter:test/);
      assert.match(res.error, /recipient-test-1/);
      assert.doesNotMatch(res.error, /a@example\.com/);
    }
    assert.equal(sent, null);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('canonical merge tags render and fill per recipient, with Friend as the missing-name fallback', async () => {
  captureBrevo();
  sent = null;
  try {
    const d = normaliseDraft({
      template: 'newsletter',
      subject: 'Hello {{first_name}} from {{fellowship_name}}',
      content: {
        doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Dear {{first_name}}, welcome to {{fellowship_name}}.' }] }] },
      },
    });
    const { html, text } = await renderCampaign(d);
    assert.match(html, /\{\{first_name\}\}/);
    const res = await brevoSend({
      subject: d.subject, html, text,
      versions: [
        { email: 'tolu@example.com', params: { first_name: 'Tolu', fellowship_name: 'Rhema Campus Fellowship', reason: 'A test message.', unsubscribe_url: 'https://example.org/unsubscribe' }, recipientId: 'contact-1' },
        { email: 'friend@example.com', params: { first_name: '', fellowship_name: 'Grace Fellowship', reason: 'A test message.', unsubscribe_url: 'https://example.org/unsubscribe' }, recipientId: 'contact-2' },
      ],
      templateKey: 'test:merge-tags',
    });
    assert.equal(res.ok, true, res.ok ? '' : res.error);
    assert.match(sent!.messageVersions[0].subject, /Hello Tolu from Rhema Campus Fellowship/);
    assert.match(sent!.messageVersions[1].subject, /Hello Friend from Grace Fellowship/);
    assert.match(sent!.messageVersions[1].textContent, /Dear Friend, welcome to Grace Fellowship/);
    for (const m of [sent!, ...sent!.messageVersions]) {
      for (const part of [m.subject, m.htmlContent, m.textContent]) assert.deepEqual(remainingPlaceholders(part), []);
    }
    assert.equal(fillPlaceholders('{{first_name}}', {}), 'Friend');
  } finally {
    globalThis.fetch = realFetch;
  }
});
