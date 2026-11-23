import assert from 'node:assert/strict';
import test from 'node:test';
import { reconcileHistoryMove, stepFrameHistory } from './historyNavigation';

test('uses the frame history stack for repeated back and forward actions', () => {
  const calls: string[] = [];
  const frame = {
    back() {
      calls.push('back');
    },
    forward() {
      calls.push('forward');
    },
  };

  assert.equal(stepFrameHistory(frame, -1), true);
  assert.equal(stepFrameHistory(frame, -1), true);
  assert.equal(stepFrameHistory(frame, 1), true);
  assert.deepEqual(calls, ['back', 'back', 'forward']);
});

test('replaces a history slot with a redirect destination without dropping forward entries', () => {
  const entries = [
    'https://start.example/',
    'https://redirect.example/',
    'https://current.example/',
  ];
  const result = reconcileHistoryMove(entries, 1, -1, 'https://destination.example/final/');

  assert.deepEqual(result, {
    entries: [
      'https://start.example/',
      'https://destination.example/final/',
      'https://current.example/',
    ],
    index: 1,
  });
});

test('matches normalized URLs when returning to a known history entry', () => {
  const entries = ['https://start.example/', 'https://middle.example/', 'https://current.example/'];
  const result = reconcileHistoryMove(entries, 1, -1, 'https://middle.example');

  assert.equal(result.index, 1);
  assert.equal(result.entries, entries);
});
