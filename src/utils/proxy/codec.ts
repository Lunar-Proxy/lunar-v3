export const codec = {
  encode: (url: string): string => {
    if (!url) return url;
    let result = '';
    for (let i = 0; i < url.length; i++) {
      result += i % 2 ? String.fromCharCode(url.charCodeAt(i) ^ 2) : url[i];
    }
    return encodeURIComponent(result);
  },
  decode: (url: string): string => {
    if (!url) return url;
    const [input, ...search] = url.split('?');
    let result = '';
    const decoded = decodeURIComponent(input);
    for (let i = 0; i < decoded.length; i++) {
      result += i % 2 ? String.fromCharCode(decoded.charCodeAt(i) ^ 2) : decoded[i];
    }
    return result + (search.length ? '?' + search.join('?') : '');
  },
};

Object.defineProperty(codec, 'codecId', { value: 'lunar-codec-v1' });
