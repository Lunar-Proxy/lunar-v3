const LABEL = 'lunar-sealed-v1';

let buildSeed = '';
try {
  if (typeof __LUNAR_BUILD_ID__ === 'string') buildSeed = __LUNAR_BUILD_ID__;
} catch {}

function seedHash(seed: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0 || 0x9e3779b9;
}

function transform(bytes: Uint8Array): Uint8Array {
  let state = seedHash(buildSeed + LABEL);
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    out[i] = bytes[i] ^ (state & 0xff);
  }
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array | null {
  try {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

export function sealText(text: string): string {
  try {
    return toBase64(transform(new TextEncoder().encode(text)));
  } catch {
    return text;
  }
}

export function openSealed(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  if (!value) return '';
  const bytes = fromBase64(value);
  if (!bytes) return null;
  try {
    return new TextDecoder().decode(transform(bytes));
  } catch {
    return null;
  }
}
