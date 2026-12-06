import assert from 'node:assert/strict';
import test from 'node:test';
import { createFontMap, fontFileForSeed, FONT_FILE, TO_CJK } from './fontmap';

test('an empty seed uses the static map and its inverse', () => {
  const map = createFontMap('');
  assert.equal(map.TO_CJK, TO_CJK);
  for (const [latin, glyph] of Object.entries(TO_CJK)) {
    assert.equal(map.TO_LATIN[glyph], latin);
  }
});

test('seeded maps are deterministic and bijective', () => {
  const a = createFontMap('lunar-seed');
  const b = createFontMap('lunar-seed');
  assert.equal(a, b);
  assert.notDeepEqual(a.TO_CJK, TO_CJK);

  for (const [latin, glyph] of Object.entries(a.TO_CJK)) {
    assert.equal(a.TO_LATIN[glyph], latin);
  }
  assert.deepEqual(
    Object.values(a.TO_CJK).sort(),
    Object.values(TO_CJK).sort(),
  );
});

test('different seeds produce different maps', () => {
  assert.notDeepEqual(createFontMap('one').TO_CJK, createFontMap('two').TO_CJK);
});

test('font file names are deterministic and hashed', () => {
  assert.equal(fontFileForSeed(''), FONT_FILE);
  assert.match(fontFileForSeed('lunar-seed'), /^\/chunks\/txtd-[0-9a-f]{8}\.woff2$/);
  assert.equal(fontFileForSeed('lunar-seed'), fontFileForSeed('lunar-seed'));
  assert.notEqual(fontFileForSeed('one'), fontFileForSeed('two'));
});
