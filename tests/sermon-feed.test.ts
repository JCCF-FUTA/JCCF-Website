import assert from 'node:assert/strict';
import { test } from 'node:test';

// "Latest sermons" (home, /media, the newsletter's sermon picker): no Shorts or teasers, and only the
// sermons playlist when one is set. The feed is faked; no network.

const entry = (id: string, title: string, short = false) => `<entry>
  <yt:videoId>${id}</yt:videoId><published>2026-12-0${id.length % 9}T10:00:00+00:00</published>
  <link rel="alternate" href="https://www.youtube.com/${short ? 'shorts/' : 'watch?v='}${id}"/>
  <media:group><media:title>${title}</media:title><media:description>d</media:description></media:group>
</entry>`;
const FEED = `<feed>${[
  entry('aaaaaaaaaa1', 'Wait for Transformation Series 😊', true),
  entry('aaaaaaaaaa2', 'The Perfect Start by Dr. Babajide Macaulay'),
  entry('aaaaaaaaaa3', 'The balance to a perfect start', true),
  entry('aaaaaaaaaa4', 'TEACHING WEEK &#39;26 | KNOWING GOD'),
].join('')}</feed>`;

const requested: string[] = [];
globalThis.fetch = (async (url: string | URL | Request) => {
  requested.push(String(url));
  return new Response(FEED, { status: 200 });
}) as typeof fetch;

delete process.env.YOUTUBE_API_KEY;
process.env.YOUTUBE_SERMONS_PLAYLIST_ID = 'PLsermons123';

test('Shorts (a /shorts/ link, or 3 minutes or shorter) are never sermons', async () => {
  const { getLatestVideos, isSermonVideo, isoSeconds, SHORT_MAX_SECONDS } = await import('@/lib/youtube');
  const list = await getLatestVideos(9);
  assert.deepEqual(list.map((v) => v.title), ['The Perfect Start by Dr. Babajide Macaulay', "TEACHING WEEK '26 · KNOWING GOD"]);

  assert.equal(SHORT_MAX_SECONDS, 180);
  assert.equal(isSermonVideo({ seconds: 180 }), false, 'exactly 3 minutes');
  assert.equal(isSermonVideo({ seconds: 59 }), false);
  assert.equal(isSermonVideo({ seconds: 181 }), true);
  assert.equal(isSermonVideo({ seconds: 3735 }), true);
  assert.equal(isSermonVideo({}), true, 'length unknown (RSS): kept unless it is a Short link');
  assert.equal(isSermonVideo({ short: true, seconds: 3600 }), false);
  assert.equal(isoSeconds('PT1H2M15S'), 3735);
  assert.equal(isoSeconds('PT58S'), 58);
  assert.equal(isoSeconds('P0D'), 0);
  assert.equal(isoSeconds('P1DT1S'), 86401);
});

test('with a sermons playlist set, only that playlist is read', async () => {
  const { getLatestVideos } = await import('@/lib/youtube');
  requested.length = 0;
  await getLatestVideos(3);
  assert.ok(requested.length > 0);
  for (const u of requested) {
    assert.match(u, /playlist_id=PLsermons123/);
    assert.doesNotMatch(u, /channel_id=/);
  }
});
