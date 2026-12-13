export const FONT_FAMILY = 'txtd';
export const FONT_FILE = '/chunks/txtd-9f3ac2e1.woff2';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function seedHash(seed: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0 || 0x9e3779b9;
}

type FontMap = {
  TO_SUB: Record<string, string>;
  TO_ORIG: Record<string, string>;
};

function pair(encoded: Record<string, string>): FontMap {
  const decoded: Record<string, string> = {};
  for (const [from, to] of Object.entries(encoded)) decoded[to] = from;
  return { TO_SUB: encoded, TO_ORIG: decoded };
}

const identity: FontMap = pair(
  Object.fromEntries(Array.from(ALPHABET, character => [character, character])),
);

const seededMaps = new Map<string, FontMap>();

export function createFontMap(seed: string): FontMap {
  if (!seed) return identity;

  const cached = seededMaps.get(seed);
  if (cached) return cached;

  let state = seedHash(seed);
  const random = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x1_0000_0000;
  };

  const source = Array.from(ALPHABET);
  let shuffled = source.slice();
  for (let attempt = 0; attempt < 64; attempt++) {
    shuffled = source.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    if (shuffled.every((character, index) => character !== source[index])) break;
  }

  const encoded: Record<string, string> = {};
  source.forEach((character, index) => {
    encoded[character] = shuffled[index];
  });
  const result = pair(encoded);
  seededMaps.set(seed, result);
  return result;
}

export function fontFileForSeed(seed: string): string {
  if (!seed) return FONT_FILE;
  const { TO_SUB } = createFontMap(seed);
  const signature = Object.entries(TO_SUB)
    .map(([from, to]) => from + to)
    .join('');
  return `/chunks/txtd-${seedHash(`${seed}:${signature}`).toString(16).padStart(8, '0')}.woff2`;
}
