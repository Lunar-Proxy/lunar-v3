import assert from 'node:assert/strict';
import { test } from 'node:test';
import { looksLikeUrl } from './url';

test('recognizes plausible URLs', () => {
  assert.equal(looksLikeUrl('example.com'), 'https://example.com/');
  assert.equal(looksLikeUrl('https://example.com/a?b=1'), 'https://example.com/a?b=1');
});

test('does not mistake search queries for URLs', () => {
  assert.equal(looksLikeUrl('node.js tutorial'), null);
  assert.equal(looksLikeUrl('hello'), null);
  assert.equal(looksLikeUrl('1.2.3.4'), null);
  assert.equal(looksLikeUrl(''), null);
});
