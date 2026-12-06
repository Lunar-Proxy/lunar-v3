import assert from 'node:assert/strict';
import test from 'node:test';
import { compileEasyList } from './easylist';

test('matches hostname and path filters', () => {
  const matcher = compileEasyList(`
! fixture
||ads.example^
||cdn.example/advertising/
`);

  assert.equal(matcher.isBlocked('https://ads.example/banner.js'), true);
  assert.equal(matcher.isBlocked('https://video.ads.example/banner.js'), true);
  assert.equal(matcher.isBlocked('https://notads.example/banner.js'), false);
  assert.equal(matcher.isBlocked('https://ads.example.evil.com/banner.js'), false);
  assert.equal(matcher.isBlocked('https://cdn.example/advertising/slot.js'), true);
  assert.equal(matcher.isBlocked('https://cdn.example/content/slot.js'), false);
});

test('honors exception, resource type, initiator domain, and third-party options', () => {
  const matcher = compileEasyList(`
||ads.example^$script,third-party
@@||ads.example/allowed.js$script
||cdn.example/ads/$image,domain=publisher.example
`);

  assert.equal(
    matcher.isBlocked('https://ads.example/ad.js', {
      destination: 'script',
      documentUrl: 'https://publisher.example/article',
    }),
    true,
  );
  assert.equal(
    matcher.isBlocked('https://ads.example/ad.js', {
      destination: 'script',
      documentUrl: 'https://ads.example/article',
    }),
    false,
  );
  assert.equal(
    matcher.isBlocked('https://ads.example/allowed.js', {
      destination: 'script',
      documentUrl: 'https://publisher.example/article',
    }),
    false,
  );
  assert.equal(
    matcher.isBlocked('https://cdn.example/ads/pixel.png', {
      destination: 'image',
      documentUrl: 'https://publisher.example/article',
    }),
    true,
  );
  assert.equal(
    matcher.isBlocked('https://cdn.example/ads/pixel.png', {
      destination: 'script',
      documentUrl: 'https://publisher.example/article',
    }),
    false,
  );
});

test('action-only options do not turn into blocking rules', () => {
  const matcher = compileEasyList(`
||example.com^$removeparam=utm_source
||example.com^$csp=script-src 'none'
||example.com^$redirect=noop.js
||example.com^$header=x-test
`);

  assert.equal(matcher.isBlocked('https://example.com/page'), false);
  assert.equal(matcher.isBlocked('https://example.com/page', { destination: 'document' }), false);
});

test('regex rules match like adblock regex rules', () => {
  const matcher = compileEasyList('/banner\\d+/$script');

  assert.equal(matcher.isBlocked('https://example.com/banner123.js', { destination: 'script' }), true);
  assert.equal(matcher.isBlocked('https://example.com/banner123.js', { destination: 'image' }), false);
  assert.equal(matcher.isBlocked('https://example.com/other.js', { destination: 'script' }), false);
});

test('badfilter disables the matching rule', () => {
  const matcher = compileEasyList(`
||ads.example^
||ads.example^$badfilter
||tracker.example^$script
||tracker.example^$script,badfilter
`);

  assert.equal(matcher.isBlocked('https://ads.example/banner.js'), false);
  assert.equal(matcher.isBlocked('https://tracker.example/t.js', { destination: 'script' }), false);
});

test('doc and frame aliases map to their resource types', () => {
  const matcher = compileEasyList(`
||example.com^$doc
||embed.example^$frame
`);

  assert.equal(matcher.isBlocked('https://example.com/', { destination: 'document' }), true);
  assert.equal(matcher.isBlocked('https://example.com/', { destination: 'script' }), false);
  assert.equal(matcher.isBlocked('https://embed.example/x', { destination: 'subdocument' }), true);
  assert.equal(matcher.isBlocked('https://embed.example/x', { destination: 'document' }), false);
});

test('important rules override exceptions', () => {
  const matcher = compileEasyList(`
||ads.example^$important
@@||ads.example^
`);

  assert.equal(matcher.isBlocked('https://ads.example/ad.js'), true);
});

test('match-case is honored only when requested', () => {
  const sensitive = compileEasyList('||example.com/Ads/$match-case');
  const insensitive = compileEasyList('||example.com/Ads/');

  assert.equal(sensitive.isBlocked('https://example.com/ads/x'), false);
  assert.equal(sensitive.isBlocked('https://example.com/Ads/x'), true);
  assert.equal(insensitive.isBlocked('https://example.com/ads/x'), true);
});

test('cosmetic and header rules are ignored', () => {
  const matcher = compileEasyList(`
example.com##.ad
example.com#@#.ad
[Adblock Plus 2.0]
`);

  assert.equal(matcher.isBlocked('https://example.com/anything'), false);
});

test('anchored patterns only match the anchored end', () => {
  const matcher = compileEasyList('|https://example.com/exact|');

  assert.equal(matcher.isBlocked('https://example.com/exact'), true);
  assert.equal(matcher.isBlocked('https://example.com/exact/more'), false);
  assert.equal(matcher.isBlocked('https://other.com/https://example.com/exact'), false);
});
