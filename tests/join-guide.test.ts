import assert from 'node:assert/strict';
import { test } from 'node:test';
import { documentsNeeded, guideText, ILLUSTRATIONS, JOIN_GUIDE_SEED } from '@/lib/join/guide';
// @ts-expect-error plain JS script, no types
import { joinGuideDocument } from '../scripts/seed-join-guide.mjs';

// The fellowship registration guide (/join-jccf): only the constitution, in plain words.

test('never quotes article or section numbers, and never mentions dues, levies or amounts', () => {
  const text = guideText(JOIN_GUIDE_SEED);
  assert.doesNotMatch(text, /\b(article|section|sub-?section|appendix)\b/i);
  assert.doesNotMatch(text, /\b(dues?|levy|levies|subscriptions?|fees?|payment|pay|naira|₦|kobo)\b/i);
  assert.doesNotMatch(text, /\d[\d,]*\s*(naira|ngn)/i);
});

test('the fields the constitution doesn’t cover start empty, so the page hides them', () => {
  for (const k of ['applicationWindow', 'whereToApply', 'universityRegistration', 'renewal'] as const) assert.equal(JOIN_GUIDE_SEED[k], undefined, k);
});

test('steps use the fixed illustration set, and the checklist collects every document once, in order', () => {
  for (const s of JOIN_GUIDE_SEED.steps) assert.ok(ILLUSTRATIONS.includes(s.illustration), s.title);
  assert.ok(ILLUSTRATIONS.length >= 6 && ILLUSTRATIONS.length <= 8);
  const docs = documentsNeeded(JOIN_GUIDE_SEED);
  assert.equal(new Set(docs).size, docs.length);
  assert.match(docs[0], /application letter/i);
  assert.ok(docs.some((d) => /doctrines/.test(d)) && docs.some((d) => /registration form/.test(d)));
  assert.deepEqual(documentsNeeded({ steps: [{ ...JOIN_GUIDE_SEED.steps[2] }, { ...JOIN_GUIDE_SEED.steps[2] }] }).length, 1);
});

test('the Studio seed is a complete joinGuide document with typed array items and unique keys', () => {
  const doc = joinGuideDocument();
  assert.equal(doc._id, 'joinGuide');
  assert.equal(doc._type, 'joinGuide');
  for (const [arr, type] of [[doc.steps, 'joinStep'], [doc.faq, 'faqItem'], [doc.requirements, 'requirementGroup']] as const) {
    assert.ok((arr as { _type: string }[]).every((x) => x._type === type));
  }
  const keys = [...doc.steps, ...doc.faq, ...doc.requirements].map((x: { _key: string }) => x._key);
  assert.equal(new Set(keys).size, keys.length);
  const blockKeys = doc.steps.flatMap((s: { body: { _key: string }[] }) => s.body.map((b) => b._key));
  assert.equal(new Set(blockKeys).size, blockKeys.length);
});
