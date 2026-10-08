// Arrow-function properties (not method shorthand) so the codec survives being
// serialized with Function.prototype.toString() when it's injected into frames.
export const codec = {
  encode: (url: string): string => {
    let result = '';
    for (let i = 0; i < url.length; i++) {
      result += url.charCodeAt(i).toString(16).padStart(2, '0');
    }
    return result;
  },
  decode: (url: string): string => {
    let result = '';
    const bytes = url.match(/.{1,2}/g) || [];
    for (const byte of bytes) {
      result += String.fromCharCode(parseInt(byte, 16));
    }
    return result;
  },
};
