export const codec = {
  encode: (url: string): string => {
    if (!url) return url;
    const output = new Array<string>(url.length);
    for (let i = 0; i < url.length; i++) {
      output[i] = i % 2 ? String.fromCharCode(url.charCodeAt(i) ^ 2) : url[i];
    }
    return encodeURIComponent(output.join(''));
  },
  decode: (url: string): string => {
    if (!url) return url;
    const index = url.indexOf('?');
    const input = index < 0 ? url : url.slice(0, index);
    const search = index < 0 ? '' : url.slice(index);
    const decoded = decodeURIComponent(input);
    const output = new Array<string>(decoded.length);
    for (let i = 0; i < decoded.length; i++) {
      output[i] = i % 2 ? String.fromCharCode(decoded.charCodeAt(i) ^ 2) : decoded[i];
    }
    return output.join('') + search;
  },
};

Object.defineProperty(codec, 'codecId', { value: 'codec-v1' });
