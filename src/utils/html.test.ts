import assert from 'node:assert/strict';
import { test } from 'node:test';
import { escapeHtml } from './html';

test('escapes every html special character', () => {
  assert.equal(
    escapeHtml('<a href="x">Tom & Jerry</a>'),
    '&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&lt;/a&gt;',
  );
});

test('leaves plain text untouched', () => {
  assert.equal(escapeHtml('hello world'), 'hello world');
});

test('coerces non-strings', () => {
  assert.equal(escapeHtml(42 as unknown as string), '42');
});
