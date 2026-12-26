import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileEasyList } from './easylist';

test('network rules apply to destination URLs, destinations and denyallow', () => {
  const matcher = compileEasyList(
    [
      '||ads.example^$script',
      '||cdn.example^$xmlhttprequest',
      '*$script,denyallow=good.example',
    ].join('\n'),
  );
  assert.equal(
    matcher.isBlocked('https://ads.example/a.js', {
      documentUrl: 'https://site.example/',
      destination: 'script',
    }),
    true,
  );
  assert.equal(
    matcher.isBlocked('https://cdn.example/api', {
      documentUrl: 'https://site.example/',
      destination: '',
    }),
    true,
  );
  assert.equal(
    matcher.isBlocked('https://good.example/a.js', {
      documentUrl: 'https://site.example/',
      destination: 'script',
    }),
    false,
  );
  assert.equal(
    matcher.isBlocked('https://other.example/a.js', {
      documentUrl: 'https://site.example/',
      destination: 'script',
    }),
    true,
  );
});

test('cosmetic rules include generic, domain, wildcard and exception syntax', () => {
  const matcher = compileEasyList(
    [
      '##.ad',
      '##.global-ad',
      'news.example##.promo',
      'news.example#@#.ad',
      'softonic.*###sponsored',
      '~skip.example##.banner',
      '###ad-slot',
    ].join('\n'),
  );

  const example = matcher.cosmeticCss('www.example.com');
  assert.match(example, /\.ad,\.global-ad,\.banner,#ad-slot\{display:none!important\}/);

  const news = matcher.cosmeticCss('news.example');
  assert.doesNotMatch(news, /\.ad[,\{]/);
  assert.match(news, /\.promo\{display:none!important\}/);

  const softonic = matcher.cosmeticCss('www.softonic.com');
  assert.match(softonic, /#sponsored\{display:none!important\}/);

  const skip = matcher.cosmeticCss('skip.example');
  assert.doesNotMatch(skip, /\.banner[,\{]/);
});

test('generichide, elemhide and specifichide control cosmetic rules', () => {
  const matcher = compileEasyList(
    [
      '##.generic-ad',
      'no-generic.example##.domain-ad',
      'shop.example##.shop-ad',
      'no-specific.example##.specific-ad',
      'all-off.example##.off-ad',
      '@@||no-generic.example^$generichide',
      '@@||no-specific.example^$specifichide',
      '@@||all-off.example^$elemhide',
    ].join('\n'),
  );
  const genericHidden = matcher.cosmeticCss('no-generic.example');
  assert.doesNotMatch(genericHidden, /\.generic-ad/);
  assert.match(genericHidden, /\.domain-ad/);
  assert.match(matcher.cosmeticCss('shop.example'), /\.generic-ad/);
  assert.match(matcher.cosmeticCss('shop.example'), /\.shop-ad/);
  const specificHidden = matcher.cosmeticCss('no-specific.example');
  assert.match(specificHidden, /\.generic-ad/);
  assert.doesNotMatch(specificHidden, /\.specific-ad/);
  assert.equal(matcher.cosmeticCss('all-off.example').includes('.off-ad'), false);
  assert.equal(matcher.cosmeticCss('all-off.example').includes('.generic-ad'), false);
});

test('extended cosmetic has() and has-text rules are exposed', () => {
  const matcher = compileEasyList(
    [
      'example.com#?#.card:has(.ad)',
      'example.com#?#.sponsor:has-text(Sponsored)',
      '*.example.org#?#.promo:has-text(Ad)',
    ].join('\n'),
  );
  assert.match(matcher.cosmeticCss('example.com'), /\.card:has\(\.ad\)/);
  assert.deepEqual(matcher.extendedCosmetic('news.example.com'), [
    { selector: '.sponsor', text: 'Sponsored' },
  ]);
  assert.deepEqual(matcher.extendedCosmetic('shop.example.org'), [
    { selector: '.promo', text: 'Ad' },
  ]);
});

test('popup destination rules are matchable', () => {
  const matcher = compileEasyList('||popup.example^$popup');
  assert.equal(
    matcher.isBlocked('https://popup.example/open', {
      documentUrl: 'https://site.example/',
      destination: 'popup',
    }),
    true,
  );
  assert.equal(
    matcher.isBlocked('https://popup.example/open', {
      documentUrl: 'https://site.example/',
      destination: 'script',
    }),
    false,
  );
});
