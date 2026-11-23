export const codec = {
  encode: (url: string): string => {
    let result = '';
    for (let i = 0; i < url.length; i++) {
      const hex = url.charCodeAt(i).toString(16);
      result += hex.length === 1 ? `0${hex}` : hex;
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
