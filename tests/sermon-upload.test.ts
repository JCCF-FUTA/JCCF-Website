import assert from 'node:assert/strict';
import { test } from 'node:test';
import { signParams, signedUpload } from '@/lib/cloudinary';
import { audioProblem, CHUNK_BYTES, formatDuration, MAX_AUDIO_BYTES, parseDuration, youtubeIdFrom } from '@/lib/sermons/audio-rules';
import { uploadInChunks, UploadPaused, UploadRefused } from '@/lib/sermons/chunked-upload';

// Sermon upload: what the browser and the server accept, and the Cloudinary signature.

test('Cloudinary signature matches the example in Cloudinary’s docs', () => {
  const sig = signParams({ eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop', public_id: 'sample_image', timestamp: '1315060510' }, 'abcd');
  assert.equal(sig, 'bfd09f95f331f558cbd1320e67aa8d488770583e');
});

test('a signed audio upload goes to the video endpoint and never carries the secret', () => {
  process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME = 'demo-cloud';
  process.env.CLOUDINARY_API_KEY = 'key-123';
  process.env.CLOUDINARY_API_SECRET = 'test-only-secret';
  try {
    const t = signedUpload('video', { folder: 'sermons/audio', public_id: '2026-12-06-the-kingdom' });
    assert.ok(t);
    assert.equal(t.url, 'https://api.cloudinary.com/v1_1/demo-cloud/video/upload');
    assert.equal(t.fields.api_key, 'key-123');
    assert.match(t.fields.timestamp, /^\d{10}$/);
    const { api_key: _k, signature, ...signed } = t.fields;
    assert.equal(signature, signParams(signed, 'test-only-secret'));
    assert.doesNotMatch(JSON.stringify(t), /test-only-secret/);
  } finally {
    for (const k of ['NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) delete process.env[k];
  }
  assert.equal(signedUpload('video', {}), null);
});

test('audio only, up to 100 MB, with the export tip when too big', () => {
  assert.equal(audioProblem('sermon.mp3', 45 * 1024 * 1024, 'audio/mpeg'), null);
  assert.equal(audioProblem('Voice Memo.M4A', 30 * 1024 * 1024, 'audio/x-m4a'), null);
  assert.equal(audioProblem('sermon.mp3', MAX_AUDIO_BYTES, ''), null);
  assert.match(audioProblem('sermon.mp3', MAX_AUDIO_BYTES + 1, 'audio/mpeg')!, /limit is 100 MB.*64–96 kbps/);
  assert.match(audioProblem('sermon.wav', 1000, 'audio/wav')!, /isn’t an MP3 or M4A/);
  assert.match(audioProblem('flyer.jpg', 1000, 'image/jpeg')!, /isn’t an MP3/);
  assert.match(audioProblem('fake.mp3', 1000, 'image/png')!, /isn’t an MP3/);
  assert.match(audioProblem('empty.mp3', 0, 'audio/mpeg')!, /empty/);
});

test('lengths and YouTube links', () => {
  assert.deepEqual(['52:10', '1:02:15', '3130', '7:5', ''].map(parseDuration), [3130, 3735, 3130, null, null]);
  assert.deepEqual([3130, 3735, 59].map(formatDuration), ['52:10', '1:02:15', '0:59']);
  assert.deepEqual([
    'https://youtu.be/dQw4w9WgXcQ?si=abc', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10', 'https://youtube.com/live/dQw4w9WgXcQ',
    'https://m.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ', 'https://vimeo.com/123', 'not a link',
  ].map(youtubeIdFrom), ['dQw4w9WgXcQ', 'dQw4w9WgXcQ', 'dQw4w9WgXcQ', 'dQw4w9WgXcQ', 'dQw4w9WgXcQ', null, null]);
});

test('a big file goes in 6 MB pieces with the right ranges, and the last answer is the result', async () => {
  const size = 20 * 1024 * 1024; // 20 MB → 6 + 6 + 6 + 2
  const ranges: string[] = [];
  const sent: number[] = [];
  const result = await uploadInChunks({
    size,
    send: async (start, end, onProgress) => { ranges.push(`${start}-${end - 1}`); onProgress(end - start); return end === size ? { secure_url: 'https://res.cloudinary.com/x/video/upload/s.mp3', duration: 3130.4 } : { done: false }; },
    onProgress: (n) => sent.push(n),
  });
  assert.deepEqual(ranges, ['0-6291455', '6291456-12582911', '12582912-18874367', '18874368-20971519']);
  assert.equal(result.secure_url, 'https://res.cloudinary.com/x/video/upload/s.mp3');
  assert.equal(sent.at(-1), size);
});

test('a dropped piece is tried again by itself; if the connection stays down it pauses and carries on from that piece', async () => {
  const size = 13 * 1024 * 1024; // 3 pieces
  let failures = 2; // the second piece fails twice, then works
  const waits: number[] = [];
  const calls: number[] = [];
  const send = async (start: number) => {
    calls.push(start);
    if (start === CHUNK_BYTES && failures-- > 0) throw new Error('The connection dropped.');
    return start + CHUNK_BYTES >= size ? { secure_url: 'u' } : {};
  };
  const ok = await uploadInChunks({ size, send, sleep: async (ms) => { waits.push(ms); } });
  assert.equal(ok.secure_url, 'u');
  assert.deepEqual(waits, [2000, 5000]);
  assert.deepEqual(calls, [0, CHUNK_BYTES, CHUNK_BYTES, CHUNK_BYTES, 2 * CHUNK_BYTES]);

  // Offline: every try fails → paused at the second piece, nothing after it was sent.
  const tried: number[] = [];
  const paused = await uploadInChunks({
    size, sleep: async () => {},
    send: async (start) => { tried.push(start); if (start >= CHUNK_BYTES) throw new Error('The connection dropped.'); return {}; },
  }).catch((e) => e);
  assert.ok(paused instanceof UploadPaused);
  assert.equal(paused.from, CHUNK_BYTES);
  assert.deepEqual(tried, [0, CHUNK_BYTES, CHUNK_BYTES, CHUNK_BYTES, CHUNK_BYTES]);
  // Retry: starts at the paused piece, not at 0.
  const resumed: number[] = [];
  const done = await uploadInChunks({ size, from: paused.from, send: async (start) => { resumed.push(start); return { secure_url: 'u2' }; } });
  assert.deepEqual(resumed, [CHUNK_BYTES, 2 * CHUNK_BYTES]);
  assert.equal(done.secure_url, 'u2');
});

test('a refusal (bad file) stops at once instead of retrying', async () => {
  let calls = 0;
  const err = await uploadInChunks({ size: 1000, sleep: async () => {}, send: async () => { calls++; throw Object.assign(new Error('Invalid file'), { fatal: true }); } }).catch((e) => e);
  assert.ok(err instanceof UploadRefused);
  assert.equal(calls, 1);
});
