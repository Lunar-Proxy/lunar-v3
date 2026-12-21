import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFrameCodec, type FrameCodecConfig } from './frame-codec';

const hex = (bytes: number[]) => bytes.map(b => b.toString(16).padStart(2, '0')).join('');

const keyBytes = Array.from({ length: 48 }, (_, i) => (i * 7 + 3) & 0xff);
const tagBytes = [1, 2, 3, 4];

const baseConfig: FrameCodecConfig = {
  version: 2,
  key: hex(keyBytes),
  tag: hex(tagBytes),
  headerLength: 40,
  nonceLength: 12,
  headerCursor: 8,
  paddingMinimum: 4,
  paddingMaximum: 12,
  padMode: 'split',
  keyStep: 5,
  nonceStep: 3,
};

const maskAt =
  (key: number[], nonceLength: number, keyStep: number, nonceStep: number) =>
  (index: number, nonce: Uint8Array) =>
    key[(index * keyStep + nonce[index % nonceLength]) % key.length] ^
    nonce[(index * nonceStep) % nonceLength];

const assertPayload = (
  config: FrameCodecConfig,
  key: number[],
  sealed: Uint8Array,
  input: Uint8Array,
) => {
  const nonceOffset = config.headerCursor;
  const nonce = sealed.subarray(nonceOffset, nonceOffset + config.nonceLength);
  const mask = maskAt(key, config.nonceLength, config.keyStep, config.nonceStep);
  const paddingOffset = nonceOffset + config.nonceLength;
  const prefixOffset = paddingOffset + 1;
  const padding = sealed[paddingOffset] ^ mask(0, nonce);
  const prefixPadding = sealed[prefixOffset] ^ mask(1, nonce);
  assert.ok(padding >= config.paddingMinimum && padding <= config.paddingMaximum);
  assert.ok(prefixPadding <= padding);
  const payloadOffset = config.headerLength + prefixPadding;
  for (let i = 0; i < input.length; i++) {
    assert.equal(sealed[payloadOffset + i], input[i] ^ mask(6 + i, nonce), `byte ${i}`);
  }
};

const lengths = [0, 1, 3, 7, 15, 16, 63, 64, 65, 1000, 5000];

for (const [name, config, key] of [
  ['even stride', baseConfig, keyBytes],
  [
    'odd stride',
    { ...baseConfig, key: hex(keyBytes.slice(0, 27)), nonceLength: 9, keyStep: 4 },
    keyBytes.slice(0, 27),
  ],
] as const) {
  const codec = createFrameCodec(config as FrameCodecConfig);
  for (const length of lengths) {
    test(`${name}: round-trips ${length} bytes and applies the expected mask`, () => {
      const input = Uint8Array.from({ length }, (_, i) => (i * 31 + 17) & 0xff);
      const sealed = new Uint8Array(codec.seal(input));
      assertPayload(config as FrameCodecConfig, key as number[], sealed, input);
      const opened = new Uint8Array(codec.unseal(sealed));
      assert.deepEqual(opened, input);
    });
  }
}

test('rejects a frame whose tag was tampered with', () => {
  const codec = createFrameCodec(baseConfig);
  const sealed = new Uint8Array(codec.seal(new TextEncoder().encode('hello world')));
  const tagOffset = baseConfig.headerCursor + baseConfig.nonceLength + 2;
  sealed[tagOffset] ^= 0xff;
  assert.throws(() => codec.unseal(sealed));
});
