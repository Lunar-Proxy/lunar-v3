import assert from 'node:assert/strict';
import test from 'node:test';
import { codec } from './codec';

test('round-trips urls, including unicode and spaces', () => {
  for (const url of [
    'https://example.com/path?x=1&y=2',
    'https://example.com/a b/c?q=hello world',
    'https://例え.jp/パス?クエリ=値',
    '',
  ]) {
    assert.equal(codec.decode(codec.encode(url)), url);
  }
});

test('encode is uri-safe', () => {
  const encoded = codec.encode('https://example.com/?a=1&b=2');
  assert.equal(encodeURIComponent(decodeURIComponent(encoded)), encoded);
  assert.equal(codec.encode(''), '');
  assert.equal(codec.decode(''), '');
});

test('decode preserves additional query segments', () => {
  const original = 'https://example.com/?a=1&b=2';
  const encoded = codec.encode(original);
  const withExtra = `${encoded}?extra?more`;
  assert.equal(codec.decode(withExtra), `${original}?extra?more`);
});
