export const codec = {
  encode: (url: string): string => {
    if (!url) return url;
    const host = location.hostname;
    let raw = '';
    let ascii = true;
    for (let i = 0; i < url.length; i++) {
      const key = (host.charCodeAt(i % host.length) * (i + 7)) & 0x1f;
      const code = url.charCodeAt(i) ^ key;
      if (code > 0x7f) ascii = false;
      raw += String.fromCharCode(code);
    }
    let binary = raw;
    if (!ascii) {
      const bytes = new TextEncoder().encode(raw);
      binary = '';
      for (let index = 0; index < bytes.length; index += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
      }
    }
    return btoa(binary).replace(/[+/=]/g, char => (char === '+' ? '-' : char === '/' ? '_' : ''));
  },
  decode: (url: string): string => {
    if (!url) return url;
    const host = location.hostname;
    const index = url.indexOf(String.fromCharCode(63));
    const input = index < 0 ? url : url.slice(0, index);
    const search = index < 0 ? '' : url.slice(index);
    if (!/^[A-Za-z0-9_-]+$/.test(input)) return url;
    try {
      const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
      const binary = atob(normalized + '='.repeat((4 - (normalized.length % 4)) % 4));
      let decoded = binary;
      let ascii = true;
      for (let i = 0; i < binary.length; i++) {
        if (binary.charCodeAt(i) > 0x7f) {
          ascii = false;
          break;
        }
      }
      if (!ascii) {
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        decoded = new TextDecoder().decode(bytes);
      }
      const out = new Array<string>(decoded.length);
      for (let i = 0; i < decoded.length; i++) {
        const key = (host.charCodeAt(i % host.length) * (i + 7)) & 0x1f;
        out[i] = String.fromCharCode(decoded.charCodeAt(i) ^ key);
      }
      const result = out.join('');
      return result + search;
    } catch {
      return url;
    }
  },
};

Object.defineProperty(codec, 'codecId', { value: 'codec-v3' });
