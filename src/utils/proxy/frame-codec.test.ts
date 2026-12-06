import assert from 'node:assert/strict';
import test from 'node:test';
import { createFrameCodec, type FrameCodecConfig } from './frame-codec';

const base: FrameCodecConfig = {
  version: 2,
  key: 'ab'.repeat(32),
  tag: 'deadbeef',
  headerLength: 40,
  nonceLength: 12,
  headerCursor: 4,
  paddingMinimum: 0,
  paddingMaximum: 20,
  padMode: 'split',
  keyStep: 3,
  nonceStep: 2,
};

const bytes = (value: string): Uint8Array => new TextEncoder().encode(value);

test('round-trips payloads for every padding mode', () => {
  for (const padMode of ['prefix', 'suffix', 'split'] as const) {
    const codec = createFrameCodec({ ...base, padMode });
    for (const value of ['', 'a', 'hello world', 'x'.repeat(4096)]) {
      const input = bytes(value);
      const output = codec.unseal(codec.seal(input));
      assert.deepEqual(new Uint8Array(output), input);
    }
  }
});

test('seals binary views, not just whole buffers', () => {
  const codec = createFrameCodec(base);
  const source = bytes('view payload');
  const view = source.subarray(2, 9);
  assert.deepEqual(new Uint8Array(codec.unseal(codec.seal(view))), view);
});

test('padding stays inside the configured range', () => {
  const codec = createFrameCodec({ ...base, paddingMinimum: 5, paddingMaximum: 5 });
  const sealed = new Uint8Array(codec.seal(bytes('payload')));
  assert.equal(sealed.length, base.headerLength + 5 + 'payload'.length);
});

test('each seal uses fresh randomness', () => {
  const codec = createFrameCodec(base);
  const first = new Uint8Array(codec.seal(bytes('same input')));
  const second = new Uint8Array(codec.seal(bytes('same input')));
  assert.notDeepEqual(first, second);
});

test('rejects malformed configurations', () => {
  const invalid: Array<Partial<FrameCodecConfig>> = [
    { version: 1 as 2 },
    { key: 'ab'.repeat(10) },
    { tag: 'dead' },
    { nonceLength: 4 },
    { nonceLength: 20 },
    { headerLength: 20 },
    { headerCursor: 0 },
    { headerCursor: 30 },
    { paddingMaximum: 64 },
    { paddingMinimum: 5, paddingMaximum: 4 },
    { padMode: 'middle' as 'split' },
    { keyStep: 0 },
    { nonceStep: 0 },
  ];
  for (const override of invalid) {
    assert.throws(() => createFrameCodec({ ...base, ...override }), /Invalid variable frame codec/);
  }
});

test('rejects truncated or tampered frames', () => {
  const codec = createFrameCodec(base);
  const sealed = new Uint8Array(codec.seal(bytes('payload')));
  assert.throws(() => codec.unseal(sealed.subarray(0, 8)), /Invalid binary transport frame/);

  const tagOffset = base.headerCursor + base.nonceLength + 2;
  const tampered = sealed.slice();
  tampered[tagOffset] ^= 0xff;
  assert.throws(() => codec.unseal(tampered), /Invalid binary transport frame/);
});
