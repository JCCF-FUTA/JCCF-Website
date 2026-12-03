import 'server-only';
import { createHash } from 'node:crypto';
import type { Draft } from './content';

/**
 * Fingerprint of everything that changes what the email looks like (not who it goes to).
 * A test send stores it; Send is allowed only while the draft still has the same fingerprint, so any
 * edit after the test needs a new test.
 */
export function draftHash(d: Draft) {
  const { template, subject, preheader, content, signatureOffice } = d;
  return createHash('sha256').update(JSON.stringify({ template, subject, preheader, content, signatureOffice })).digest('hex');
}
