import assert from 'node:assert/strict';
import test from 'node:test';
import { compileEasyList } from './easylist';

test('matches official EasyList hostname and path filters', () => {
  const matcher = compileEasyList(`
! EasyList fixture
||ads.example^
||cdn.example/advertising/
`);

  assert.equal(matcher.isBlocked('https://ads.example/banner.js'), true);
  assert.equal(matcher.isBlocked('https://video.ads.example/banner.js'), true);
  assert.equal(matcher.isBlocked('https://notads.example/banner.js'), false);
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
