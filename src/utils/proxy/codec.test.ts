import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codec } from './codec';

if (!('location' in globalThis)) {
  Object.defineProperty(globalThis, 'location', {
    value: { hostname: 'lunar.test', origin: 'http://lunar.test' },
    configurable: true,
  });
}

test('round-trips URLs, hash fragments and plain text', () => {
  for (const value of [
    'https://example.com/path?q=1#section-2',
    '#section-2',
    'section-2',
    '/internal/route',
    '日本語のテキスト',
    '',
  ]) {
    assert.equal(codec.decode(codec.encode(value)), value, value);
  }
});

test('encodes to a url-safe alphabet', () => {
  assert.match(codec.encode('https://example.com/a?b=c#d'), /^[A-Za-z0-9_-]+$/);
});
