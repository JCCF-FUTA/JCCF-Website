import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sitePath } from '@/lib/site-path';

// Hydration error #418 on the home page: when Vercel regenerates "/" in the background, the server renders
// it as "/index". The Back button and the menu must see "/" in both places.
test('the home page is "/" whether rendered as "/" or "/index"', () => {
  assert.equal(sitePath('/'), '/');
  assert.equal(sitePath('/index'), '/');
  assert.equal(sitePath('/index/'), '/');
  assert.equal(sitePath(null), '/');
  assert.equal(sitePath('/about'), '/about');
  assert.equal(sitePath('/blog/index-of-sermons'), '/blog/index-of-sermons');
});
