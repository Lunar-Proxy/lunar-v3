import assert from 'node:assert/strict';
import test from 'node:test';
import {
  fixGnMathHtmlMime,
  gnMathAssetMime,
  rawGithubUrlFromJsdelivr,
  rewriteGnMathAssetUrls,
} from './gnMathMime';

test('fixes the html mime for gn-math pages on raw.githubusercontent.com', () => {
  const headers: [string, string][] = [['content-type', 'text/plain; charset=utf-8']];
  const changed = fixGnMathHtmlMime(
    'https://raw.githubusercontent.com/gn-math/html/main/game.html',
    200,
    headers,
  );

  assert.equal(changed, true);
  assert.deepEqual(headers, [['content-type', 'text/html; charset=utf-8']]);
});

test('leaves the html mime alone when it already matches', () => {
  const headers: [string, string][] = [['content-type', 'text/html; charset=utf-8']];
  assert.equal(
    fixGnMathHtmlMime(
      'https://raw.githubusercontent.com/gn-math/html/main/game.html',
      200,
      headers,
    ),
    false,
  );
});

test('ignores non-html or non-successful gn-math responses', () => {
  const headers: [string, string][] = [];
  assert.equal(fixGnMathHtmlMime('https://example.com/gn-math/html/a.html', 200, headers), false);
  assert.equal(
    fixGnMathHtmlMime('https://raw.githubusercontent.com/gn-math/html/main/a.js', 200, headers),
    false,
  );
  assert.equal(
    fixGnMathHtmlMime('https://raw.githubusercontent.com/gn-math/html/main/a.html', 404, headers),
    false,
  );
  assert.equal(fixGnMathHtmlMime('not a url', 200, headers), false);
});

test('maps gn-math asset extensions to mime types', () => {
  const base = 'https://raw.githubusercontent.com/o/r/main/gn-math/assets/';
  assert.equal(gnMathAssetMime(base + 'game.wasm'), 'application/wasm');
  assert.equal(gnMathAssetMime(base + 'icon.SVG'), 'image/svg+xml');
  assert.equal(gnMathAssetMime(base + 'data.unityweb'), 'application/octet-stream');
  assert.equal(gnMathAssetMime(base + 'weird.xyz'), null);
  assert.equal(gnMathAssetMime('https://example.com/game.wasm'), null);
});

test('rewrites jsdelivr asset urls to raw github', () => {
  assert.equal(
    rewriteGnMathAssetUrls(
      '<img src="https://cdn.jsdelivr.net/gh/owner/repo@v1.2.3/assets/icon.png"><script src="https://cdn.jsdelivr.net/gh/owner/repo@main/game.js"></script>',
    ),
    '<img src="https://raw.githubusercontent.com/owner/repo/v1.2.3/assets/icon.png"><script src="https://raw.githubusercontent.com/owner/repo/main/game.js"></script>',
  );
});

test('converts a jsdelivr url with path, query and hash', () => {
  assert.equal(
    rawGithubUrlFromJsdelivr('https://cdn.jsdelivr.net/gh/owner/repo@v1/game/index.html?x=1#top'),
    'https://raw.githubusercontent.com/owner/repo/v1/game/index.html?x=1#top',
  );
  assert.equal(rawGithubUrlFromJsdelivr('https://cdn.jsdelivr.net/gh/owner/repo@v1'), 'https://raw.githubusercontent.com/owner/repo/v1');
  assert.equal(rawGithubUrlFromJsdelivr('https://example.com/gh/owner/repo@v1/a'), null);
  assert.equal(rawGithubUrlFromJsdelivr('https://cdn.jsdelivr.net/npm/pkg@1/a.js'), null);
});
