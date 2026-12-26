import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fillMergeTagDocument, fillMergeTags, normalizeMergeTags, remainingMergeTags } from '@/lib/email-templates/merge-tags';

test('normalizes broken brace spacing and fills bare and params tags from the same values', () => {
  const text = '{ {first_name} } — {{ params.greeting }} {{params.manage_url}} {{unsubscribe_url}} {{reason}}';
  const filled = fillMergeTags(text, {
    first_name: 'Ada',
    greeting: 'Dear Ada,',
    manage_url: '/preferences',
    unsubscribe_url: '/unsubscribe',
    reason: 'Subscribed',
  });
  assert.equal(filled, 'Ada — Dear Ada, /preferences /unsubscribe Subscribed');
  assert.equal(normalizeMergeTags('{ {first_name} }'), '{{first_name}}');
});

test('walks rich-text documents and fills every string, including nested text nodes', () => {
  const document = {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Dear { {first_name} },' }] },
      { type: 'paragraph', content: [{ type: 'text', text: '{{params.fellowship_name}}' }] },
    ],
  };
  assert.deepEqual(fillMergeTagDocument(document, { first_name: 'Ada', fellowship_name: 'Rhema Campus Fellowship' }), {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Dear Ada,' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Rhema Campus Fellowship' }] },
    ],
  });
});

test('uses Friend for a missing first name and reports unresolved or malformed tags', () => {
  assert.equal(fillMergeTags('{{first_name}}', {}), 'Friend');
  assert.deepEqual(remainingMergeTags('{{params.bad}}', '{ {missing} }'), ['params.bad', 'missing']);
  assert.deepEqual(remainingMergeTags('{{missing-tag}}'), ['malformed']);
  assert.deepEqual(remainingMergeTags('{\u200b{ literal }\u200b}'), []);
});
