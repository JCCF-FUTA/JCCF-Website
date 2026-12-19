import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { POST as prayer } from '@/app/api/prayer/route';
import { ipOf, resetIpLimits, tooManyTries, TOO_MANY_TRIES } from '@/lib/ip-limit';

// Group 9 A3: 10 tries a minute and 50 an hour from one IP, per endpoint, before anything else runs.

const req = (headers: Record<string, string>) => new Request('http://localhost/api/prayer', { method: 'POST', headers, body: '{}' });
beforeEach(() => { resetIpLimits(); delete process.env.UPSTASH_REDIS_REST_URL; delete process.env.UPSTASH_REDIS_REST_TOKEN; });

test('the IP is the first x-forwarded-for value, else x-real-ip', () => {
  assert.equal(ipOf(req({ 'x-forwarded-for': '1.2.3.4, 10.0.0.1' })), '1.2.3.4');
  assert.equal(ipOf(req({ 'x-real-ip': '5.6.7.8' })), '5.6.7.8');
  assert.equal(ipOf(req({})), null);
});

test('the 11th quick try from one IP gets 429 with the plain message; other IPs and endpoints are unaffected', async () => {
  const now = Date.parse('2026-12-19T10:00:10Z');
  for (let i = 0; i < 10; i++) assert.equal(await tooManyTries(req({ 'x-forwarded-for': '9.9.9.9' }), 'prayer', now), null);
  const res = await tooManyTries(req({ 'x-forwarded-for': '9.9.9.9' }), 'prayer', now);
  assert.equal(res?.status, 429);
  assert.deepEqual(await res!.json(), { ok: false, error: TOO_MANY_TRIES });
  assert.equal(await tooManyTries(req({ 'x-forwarded-for': '8.8.8.8' }), 'prayer', now), null);
  assert.equal(await tooManyTries(req({ 'x-forwarded-for': '9.9.9.9' }), 'contact', now), null);
  // A minute later the minute count starts again.
  assert.equal(await tooManyTries(req({ 'x-forwarded-for': '9.9.9.9' }), 'prayer', now + 60_000), null);
});

test('50 an hour: spread over minutes, the 51st is refused', async () => {
  const start = Date.parse('2026-12-19T11:00:00Z');
  for (let i = 0; i < 50; i++) assert.equal(await tooManyTries(req({ 'x-forwarded-for': '7.7.7.7' }), 'newsletter', start + Math.floor(i / 9) * 60_000), null);
  assert.equal((await tooManyTries(req({ 'x-forwarded-for': '7.7.7.7' }), 'newsletter', start + 10 * 60_000))?.status, 429);
});

test('the real endpoint answers 429 after 10 quick tries', async () => {
  const send = () => prayer(new Request('http://localhost/api/prayer', { method: 'POST', headers: { 'x-forwarded-for': '6.6.6.6' }, body: 'not json' }));
  for (let i = 0; i < 10; i++) assert.notEqual((await send()).status, 429);
  const res = await send();
  assert.equal(res.status, 429);
  assert.equal((await res.json()).error, TOO_MANY_TRIES);
});

test('Upstash is used when set (hashed key, no IP), and memory takes over if it fails', async () => {
  process.env.UPSTASH_REDIS_REST_URL = 'https://example.upstash.io';
  process.env.UPSTASH_REDIS_REST_TOKEN = 't';
  const real = globalThis.fetch;
  const bodies: string[] = [];
  globalThis.fetch = (async (_u: string, init: RequestInit) => { bodies.push(String(init.body)); return new Response(JSON.stringify([{ result: 11 }, { result: 1 }, { result: 11 }, { result: 1 }])); }) as typeof fetch;
  try {
    assert.equal((await tooManyTries(req({ 'x-forwarded-for': '4.4.4.4' }), 'contact'))?.status, 429);
    assert.ok(!bodies[0].includes('4.4.4.4'));
    globalThis.fetch = (async () => { throw new Error('down'); }) as typeof fetch;
    assert.equal(await tooManyTries(req({ 'x-forwarded-for': '4.4.4.4' }), 'contact'), null);
  } finally { globalThis.fetch = real; }
});
