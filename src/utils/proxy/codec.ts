export const codec = {
  encode: (url: string): string => {
    if (!url) return url;
    const host = location.hostname;
    if (!host) return encodeURIComponent(url);
    const out = new Array<string>(url.length);
    for (let i = 0; i < url.length; i++) {
      const key = (host.charCodeAt(i % host.length) * (i + 7)) & 0x1f;
      out[i] = String.fromCharCode(url.charCodeAt(i) ^ key);
    }
    return encodeURIComponent(out.join(''));
  },
  decode: (url: string): string => {
    if (!url) return url;
    const host = location.hostname;
    const index = url.indexOf(String.fromCharCode(63));
    const input = index < 0 ? url : url.slice(0, index);
    const search = index < 0 ? '' : url.slice(index);
    try {
      const decoded = decodeURIComponent(input);
      if (!host) return decoded + search;
      const out = new Array<string>(decoded.length);
      for (let i = 0; i < decoded.length; i++) {
        const key = (host.charCodeAt(i % host.length) * (i + 7)) & 0x1f;
        out[i] = String.fromCharCode(decoded.charCodeAt(i) ^ key);
      }
      return out.join('') + search;
    } catch {
      return url;
    }
  },
};

Object.defineProperty(codec, 'codecId', { value: 'codec-v2' });
