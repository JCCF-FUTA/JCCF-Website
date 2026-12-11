import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  audioProblem, bitrateFor, expectedMp3Bytes, isVideoFile, MAX_AUDIO_BYTES, MAX_SOURCE_BYTES, needsConversion,
  OUTPUT_BUDGET_BYTES, SOURCE_TOO_BIG, sourceProblem,
} from '@/lib/sermons/audio-rules';

// Big sermon recordings: what may be chosen, what is converted in the browser, and at which bitrate.
// All by calculation: no media files are committed.

const MB = 1024 * 1024;
const h = (hours: number, minutes = 0) => hours * 3600 + minutes * 60;

test('bitrate by length: 96 kbps to 2h10, 64 kbps to 3h15, then 48 kbps', () => {
  assert.equal(bitrateFor(h(0, 45)), 96);
  assert.equal(bitrateFor(h(2, 10)), 96);
  assert.equal(bitrateFor(h(2, 10) + 1), 64);
  assert.equal(bitrateFor(h(3, 15)), 64);
  assert.equal(bitrateFor(h(3, 15) + 1), 48);
  assert.equal(bitrateFor(h(4)), 48);
  // Unknown length: the lowest normal tier; the size is checked after converting.
  assert.equal(bitrateFor(null), 48);
  assert.equal(bitrateFor(Number.NaN), 48);
});

test('every length gets a bitrate whose MP3 stays under 95 MB, or none at all', () => {
  for (let sec = 60; sec <= h(8); sec += 60) {
    const kbps = bitrateFor(sec);
    if (kbps == null) {
      assert.ok(expectedMp3Bytes(sec, 32) > OUTPUT_BUDGET_BYTES, `${sec}s refused though 32 kbps would fit`);
      continue;
    }
    assert.ok(expectedMp3Bytes(sec, kbps) <= OUTPUT_BUDGET_BYTES, `${sec}s at ${kbps} kbps is over 95 MB`);
  }
  // Past ~4h30 even 48 kbps is too big: it steps down instead of making an MP3 Cloudinary would refuse.
  assert.equal(bitrateFor(h(5)), 40);
  assert.equal(bitrateFor(h(6)), 32);
  assert.equal(bitrateFor(h(7)), null);
});

test('a 3-hour sermon comes out under 95 MB', () => {
  const kbps = bitrateFor(h(3));
  assert.equal(kbps, 64);
  const bytes = expectedMp3Bytes(h(3), kbps!);
  assert.ok(bytes < 95 * MB, `${(bytes / MB).toFixed(1)} MB`);
  assert.ok(bytes < MAX_AUDIO_BYTES);
  // 64 kbps × 3 h = 86.4 MB of audio before headers and tags.
  assert.ok(Math.abs(bytes / 1e6 - 87.3) < 0.2, `${bytes / 1e6} MB`);
});

test('files over 250 MB are refused with the trim-or-export message', () => {
  assert.equal(sourceProblem('Sunday.wav', MAX_SOURCE_BYTES, 'audio/wav'), null);
  assert.equal(sourceProblem('Sunday.wav', MAX_SOURCE_BYTES + 1, 'audio/wav'), SOURCE_TOO_BIG);
  assert.equal(sourceProblem('Service.mov', 400 * MB, 'video/quicktime'), 'This file is over 250 MB. Trim or export it as an MP3 first.');
});

test('the formats that may be chosen', () => {
  for (const [name, type] of [
    ['a.mp3', 'audio/mpeg'], ['a.m4a', 'audio/x-m4a'], ['a.aac', 'audio/aac'], ['a.wav', 'audio/wav'], ['a.ogg', 'audio/ogg'],
    ['a.ogg', 'application/ogg'], ['a.opus', 'audio/opus'], ['a.mp4', 'video/mp4'], ['a.MOV', 'video/quicktime'], ['a.webm', 'video/webm'],
    ['a.webm', ''],
  ]) assert.equal(sourceProblem(name, MB, type), null, `${name} ${type}`);
  assert.match(sourceProblem('flyer.jpg', MB, 'image/jpeg')!, /isn’t an audio or video file/);
  assert.match(sourceProblem('fake.mp3', MB, 'image/png')!, /isn’t an audio or video file/);
  assert.match(sourceProblem('a.mp3', 0, 'audio/mpeg')!, /empty/);
});

test('an MP3 under 100 MB uploads as it is; anything else is converted first', () => {
  assert.equal(needsConversion('Sunday.mp3', 40 * MB), false);
  assert.equal(needsConversion('SUNDAY.MP3', MAX_AUDIO_BYTES), false);
  assert.equal(needsConversion('Sunday.mp3', MAX_AUDIO_BYTES + 1), true);
  assert.equal(needsConversion('Sunday.m4a', 10 * MB), true);
  assert.equal(needsConversion('Sunday.wav', 10 * MB), true);
  assert.equal(needsConversion('Service.mp4', 10 * MB), true);
  // What is uploaded is still checked by the server's rule (MP3/M4A/AAC up to 100 MB).
  assert.equal(audioProblem('Sunday.mp3', 87 * MB, 'audio/mpeg'), null);
});

test('video files are recognised, so the "add the YouTube link" reminder shows', () => {
  assert.equal(isVideoFile('Service.mp4'), true);
  assert.equal(isVideoFile('Service.MOV'), true);
  assert.equal(isVideoFile('Service.webm', 'video/webm'), true);
  assert.equal(isVideoFile('Voice.webm', 'audio/webm'), false);
  assert.equal(isVideoFile('Voice.m4a', 'audio/mp4'), false);
});
