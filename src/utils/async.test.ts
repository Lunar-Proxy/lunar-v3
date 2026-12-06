import assert from 'node:assert/strict';
import test from 'node:test';
import { withTimeout } from './async';

test('resolves with the underlying value', async () => {
  assert.equal(await withTimeout(Promise.resolve(42), 1000), 42);
});

test('rejects with the custom message when the promise is too slow', async () => {
  const slow = new Promise(resolve => setTimeout(resolve, 500));
  await assert.rejects(withTimeout(slow, 5, 'too slow'), /too slow/);
});

test('uses the default timeout message', async () => {
  await assert.rejects(withTimeout(new Promise(() => {}), 5), /Operation timed out/);
});

test('clears its timer once the promise settles', async () => {
  const started = Date.now();
  await withTimeout(Promise.resolve('ok'), 60_000);
  assert.ok(Date.now() - started < 1000);
});

test('propagates the original rejection', async () => {
  await assert.rejects(withTimeout(Promise.reject(new Error('boom')), 1000), /boom/);
});
