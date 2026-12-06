import assert from 'node:assert/strict';
import test from 'node:test';
import { cacheGet, cacheSet, cacheWrap } from './cache';

test('stores and reads values until the ttl expires', async () => {
  cacheSet('cache:ttl', { value: 1 }, 1000);
  assert.deepEqual(cacheGet('cache:ttl'), { value: 1 });

  cacheSet('cache:expired', 'gone', 0);
  assert.equal(cacheGet('cache:expired'), undefined);
});

test('negative ttl is clamped to immediate expiry', () => {
  cacheSet('cache:negative', 'gone', -50);
  assert.equal(cacheGet('cache:negative'), undefined);
});

test('evicts the oldest entry past the cap', () => {
  cacheSet('cache:first', 1);
  for (let i = 0; i < 512; i++) cacheSet(`cache:fill:${i}`, i);
  assert.equal(cacheGet('cache:first'), undefined);
  assert.equal(cacheGet('cache:fill:511'), 511);
});

test('cacheWrap deduplicates concurrent calls', async () => {
  let calls = 0;
  const load = () =>
    cacheWrap('cache:wrap', async () => {
      calls++;
      await new Promise(resolve => setTimeout(resolve, 10));
      return 'value';
    });

  const [a, b] = await Promise.all([load(), load()]);
  assert.equal(a, 'value');
  assert.equal(b, 'value');
  assert.equal(calls, 1);
});

test('cacheWrap does not cache failures', async () => {
  let calls = 0;
  const failing = () =>
    cacheWrap('cache:fail', () => {
      calls++;
      throw new Error('nope');
    });

  await assert.rejects(failing(), /nope/);
  await assert.rejects(failing(), /nope/);
  assert.equal(calls, 2);
});
