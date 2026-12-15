function transform(value: string, host: string): string {
  if (!host) return value;
  const out = new Array<string>(value.length);
  let hostIndex = 0;
  for (let i = 0; i < value.length; i++) {
    const key = (host.charCodeAt(hostIndex) * (i + 7)) & 0x1f;
    out[i] = String.fromCharCode(value.charCodeAt(i) ^ key);
    if (++hostIndex === host.length) hostIndex = 0;
  }
  return out.join('');
}

export const codec = {
  encode: (url: string): string => {
    if (!url) return url;
    return encodeURIComponent(transform(url, location.hostname));
  },
  decode: (url: string): string => {
    if (!url) return url;
    const index = url.indexOf('?');
    const input = index < 0 ? url : url.slice(0, index);
    const search = index < 0 ? '' : url.slice(index);
    try {
      return transform(decodeURIComponent(input), location.hostname) + search;
    } catch {
      return url;
    }
  },
};

Object.defineProperty(codec, 'codecId', { value: 'codec-v2' });
