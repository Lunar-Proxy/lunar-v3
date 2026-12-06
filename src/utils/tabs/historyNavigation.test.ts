import assert from 'node:assert/strict';
import test from 'node:test';
import { reconcileHistoryMove, stepFrameHistory } from './historyNavigation';

test('keeps the history when the pending target is reached', () => {
  const entries = ['https://a.test/', 'https://b.test/', 'https://c.test/'];
  assert.deepEqual(reconcileHistoryMove(entries, 1, -1, 'https://b.test/'), {
    entries,
    index: 1,
  });
});

test('normalizes trailing slashes when matching', () => {
  const entries = ['https://a.test/page/', 'https://b.test/'];
  assert.deepEqual(reconcileHistoryMove(entries, 0, -1, 'https://a.test/page'), {
    entries,
    index: 0,
  });
});

test('rewrites the target entry when the browser landed elsewhere', () => {
  const entries = ['https://a.test/', 'https://b.test/', 'https://c.test/'];
  assert.deepEqual(reconcileHistoryMove(entries, 1, 1, 'https://redirect.test/'), {
    entries: ['https://a.test/', 'https://redirect.test/', 'https://c.test/'],
    index: 1,
  });
});

test('clamps an out-of-range target back to the previous index', () => {
  const entries = ['https://a.test/'];
  assert.deepEqual(reconcileHistoryMove(entries, 5, 1, 'https://x.test/'), {
    entries,
    index: 4,
  });
});

test('steps frame history only when the frame supports it', () => {
  let backed = 0;
  assert.equal(stepFrameHistory({ back: () => backed++ }, -1), true);
  assert.equal(backed, 1);
  assert.equal(stepFrameHistory({}, 1), false);
  assert.equal(stepFrameHistory(null, -1), false);
});
