import assert from 'node:assert/strict';
import test from 'node:test';
import { errorMessage, renderErrorPage } from './errorPage';

test('formats and bounds error details without leaking addresses', () => {
  assert.equal(
    errorMessage(new Error('Request to https://private.example/path failed')),
    'Request to [address] failed',
  );
  assert.equal(errorMessage(`x${'y'.repeat(400)}`).length, 320);
});

test('renders escaped error values and shared theme defaults', () => {
  const html = renderErrorPage(
    '<style>__ERROR_PAGE_STYLE__</style><h1>__ADDRESS__</h1><p>__ERROR__</p>',
    'body{color:var(--text)}',
    { address: '<script>alert(1)</script>', detail: 'bad "input" & data' },
  );

  assert.match(html, /--background:#1e1e2e/);
  assert.match(html, /body\{color:var\(--text\)\}/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /bad &quot;input&quot; &amp; data/);
  assert.doesNotMatch(html, /<script>alert/);
});
