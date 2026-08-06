export interface LrcWord {
  time: number;
  text: string;
}

export interface LrcLine {
  time: number;
  endTime: number;
  plainText: string;
  words: LrcWord[];
}

function toSec(m: string, s: string): number {
  return parseInt(m) * 60 + parseFloat(s);
}

export function parseLrc(raw: string, duration = 0): LrcLine[] {
  let metaOffset = 0;
  const om = raw.match(/\[offset:\s*([+-]?\d+)\s*\]/i);
  if (om) metaOffset = parseInt(om[1], 10) || 0;

  const tagRe = /\[(\d+):(\d+\.?\d*)\]/g;
  const stamps: { time: number; start: number; end: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(raw))) {
    stamps.push({ time: toSec(m[1], m[2]), start: m.index, end: tagRe.lastIndex });
  }
  if (!stamps.length) return [];

  const pieces: { time: number; text: string }[] = [];
  stamps.forEach((s, i) => {
    const next = stamps[i + 1];
    const text = raw.slice(s.end, next ? next.start : raw.length).trim();
    if (text && !/^\[[a-z]+:/i.test(text)) pieces.push({ time: s.time, text });
  });

  const out: LrcLine[] = [];
  for (const { time, text } of pieces) {
    const tokens = [...text.matchAll(/<(\d+):(\d+\.?\d*)>([^<]*)/g)];
    if (tokens.length) {
      const groups = tokens.map((m, gi) => ({
        t: toSec(m[1], m[2]),
        nextT: gi + 1 < tokens.length ? toSec(tokens[gi + 1][1], tokens[gi + 1][2]) : null,
        ws: m[3].trim().split(/\s+/).filter(Boolean),
      }));
      const words: LrcWord[] = groups.flatMap(({ t, nextT, ws }) => {
        const n = ws.length;
        const span = nextT !== null ? nextT - t : 0.8;
        return ws.map((w, i) => ({ text: w, time: t + (span / n) * i }));
      });
      if (words.length)
        out.push({
          time,
          endTime: 0,
          plainText: words.map(w => w.text).join(' '),
          words,
        });
    } else {
      const clean = text.replace(/<[^>]*>/g, '').trim();
      if (clean) out.push({ time, endTime: 0, plainText: clean, words: [] });
    }
  }

  const shift = metaOffset / 1000;
  for (const l of out) l.time = Math.max(0, l.time + shift);
  out.sort((a, b) => a.time - b.time);
  out.forEach((l, i) => {
    l.endTime = out[i + 1]?.time ?? Math.min(6, duration - l.time);
  });
  for (const l of out) {
    if (l.words.length) continue;
    const ws = l.plainText.split(/\s+/).filter(Boolean);
    if (!ws.length) continue;
    const span = Math.max(0.35, l.endTime - l.time);
    const per = span / ws.length;
    l.words = ws.map((w, i) => ({ text: w, time: l.time + per * i }));
  }
  return out;
}

export function parsePlainLyrics(raw: string): LrcLine[] {
  return raw
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean)
    .map((plainText, i) => ({ time: i * 4, endTime: i * 4 + 4, plainText, words: [] }));
}
