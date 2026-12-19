import 'server-only';
import { NextResponse } from 'next/server';
import { hashIp } from './contact/rate-limit';

/**
 * Per-IP burst limit on the public form endpoints (POST /api/newsletter, /api/contact, /api/prayer,
 * /api/testimonies): at most 10 tries a minute and 50 an hour from one IP, per endpoint. It runs first,
 * before the body is read or Turnstile is asked, so a flood costs almost nothing. The slower per-form
 * limits (lib/rate-limit.ts, 5 in 10 minutes) still apply after it.
 *
 * Counted in Upstash Redis when UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are set (its REST API,
 * called with fetch: no extra package). Otherwise, or if Upstash doesn't answer, counted in this server
 * instance's memory. On Vercel each instance keeps its own count, so the memory fallback is per instance.
 *
 * The IP is never stored or logged: only a keyed hash of it (lib/contact/rate-limit.ts hashIp).
 */
export const IP_LIMITS = [
  { name: 'm', max: 10, seconds: 60 },
  { name: 'h', max: 50, seconds: 3600 },
] as const;
export const TOO_MANY_TRIES = 'Too many tries. Wait a minute and try again.';

/** The caller's IP: the first x-forwarded-for value, else x-real-ip. */
export function ipOf(req: Request): string | null {
  const fwd = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return fwd || req.headers.get('x-real-ip')?.trim() || null;
}

const memory = new Map<string, { n: number; until: number }>();

/** One fixed-window count in memory. Exported for tests. */
export function memoryCount(key: string, seconds: number, now = Date.now()): number {
  const hit = memory.get(key);
  if (!hit || hit.until <= now) {
    memory.set(key, { n: 1, until: now + seconds * 1000 });
    if (memory.size > 10_000) for (const [k, v] of memory) if (v.until <= now) memory.delete(k);
    return 1;
  }
  hit.n += 1;
  return hit.n;
}

/** Test helper: forget every count. */
export function resetIpLimits() { memory.clear(); }

async function upstashCounts(keys: { key: string; seconds: number }[]): Promise<number[] | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL?.replace(/\/$/, '');
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  try {
    const commands = keys.flatMap(({ key, seconds }) => [['INCR', key], ['EXPIRE', key, String(seconds), 'NX']]);
    const res = await fetch(`${url}/pipeline`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(commands), signal: AbortSignal.timeout(1500), cache: 'no-store',
    });
    if (!res.ok) return null;
    const out = (await res.json()) as { result?: unknown; error?: string }[];
    const counts = keys.map((_, i) => Number(out[i * 2]?.result));
    return counts.every(Number.isFinite) ? counts : null;
  } catch {
    return null;
  }
}

/**
 * Count this try. Returns the 429 response when the IP is over either limit, else null.
 * `route` keeps each endpoint's count apart.
 */
export async function tooManyTries(req: Request, route: string, now = Date.now()): Promise<Response | null> {
  const who = hashIp(ipOf(req)).slice(0, 32);
  const keys = IP_LIMITS.map((l) => ({ key: `jccf:rl:${route}:${l.name}:${Math.floor(now / (l.seconds * 1000))}:${who}`, seconds: l.seconds }));
  const counts = (await upstashCounts(keys)) ?? keys.map((k) => memoryCount(k.key, k.seconds, now));
  const over = IP_LIMITS.some((l, i) => counts[i] > l.max);
  if (!over) return null;
  return NextResponse.json({ ok: false, error: TOO_MANY_TRIES }, { status: 429, headers: { 'Retry-After': '60' } });
}
