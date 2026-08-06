const colorCache = new Map<string, { gradient: string; isLight: boolean }>();

export function extractColors(src: string): Promise<{ gradient: string; isLight: boolean }> {
  const cached = colorCache.get(src);
  if (cached) return Promise.resolve(cached);
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, 64, 64);
      const d = ctx.getImageData(0, 0, 64, 64).data;
      let rS = 0,
        gS = 0,
        bS = 0,
        n = 0;
      let rT = 0,
        gT = 0,
        bT = 0,
        tC = 0;
      let rB = 0,
        gB = 0,
        bB = 0,
        bC = 0;
      for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
          const i = (y * 64 + x) * 4;
          rS += d[i];
          gS += d[i + 1];
          bS += d[i + 2];
          n++;
          if (y < 32) {
            rT += d[i];
            gT += d[i + 1];
            bT += d[i + 2];
            tC++;
          } else {
            rB += d[i];
            gB += d[i + 1];
            bB += d[i + 2];
            bC++;
          }
        }
      }
      const ar = Math.round(rS / n),
        ag = Math.round(gS / n),
        ab = Math.round(bS / n);
      const tr = Math.round(rT / tC),
        tg = Math.round(gT / tC),
        tb = Math.round(bT / tC);
      const br = Math.round(rB / bC),
        bg2 = Math.round(gB / bC),
        bb = Math.round(bB / bC);
      const avgLum = (0.299 * ar + 0.587 * ag + 0.114 * ab) / 255;
      const gradient = `linear-gradient(180deg, rgb(${tr},${tg},${tb}) 0%, rgb(${br},${bg2},${bb}) 100%)`;
      const result = { gradient, isLight: avgLum > 0.55 };
      if (colorCache.size < 40) colorCache.set(src, result);
      resolve(result);
    };
    img.onerror = () => resolve({ gradient: 'var(--color-bg-default)', isLight: false });
    img.src = src;
  });
}
