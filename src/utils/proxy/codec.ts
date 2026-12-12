const SEED = (() => {
  try {
    if (typeof __LUNAR_BUILD_ID__ === 'string' && __LUNAR_BUILD_ID__) return __LUNAR_BUILD_ID__;
  } catch {}
  return 'lunar';
})();

const KEY = (() => {
  let state = 0x811c9dc5;
  for (let i = 0; i < SEED.length; i++) state = Math.imul(state ^ SEED.charCodeAt(i), 0x01000193);
  state ||= 0x9e3779b9;
  const key = new Uint8Array(32);
  for (let i = 0; i < key.length; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    key[i] = state & 0x1f;
  }
  return key;
})();

const xor = (value: string): string => {
  const out = new Array<string>(value.length);
  for (let i = 0; i < value.length; i++) {
    out[i] = String.fromCharCode(value.charCodeAt(i) ^ KEY[i & 31]);
  }
  return out.join('');
};

export const codec = {
  encode: (url: string): string => (url ? encodeURIComponent(xor(url)) : url),
  decode: (url: string): string => {
    if (!url) return url;
    const index = url.indexOf('?');
    const input = index < 0 ? url : url.slice(0, index);
    const search = index < 0 ? '' : url.slice(index);
    try {
      return xor(decodeURIComponent(input)) + search;
    } catch {
      return url;
    }
  },
};

Object.defineProperty(codec, 'codecId', { value: 'codec-v2' });
