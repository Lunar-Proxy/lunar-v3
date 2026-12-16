import fs from 'fs/promises';
import path from 'path';
import { pathToFileURL } from 'node:url';
import opentypePkg from 'opentype.js';
import { compress, decompress } from 'wawoff2';
import {
  createFontMap,
  fontFileForSeed,
  fontFamilyForSeed,
} from '../../src/utils/ui/fontmap';
import { loadBuildManifest } from './buildConfig';

const buildId = loadBuildManifest()?.buildId ?? '';
const { TO_SUB, TO_ORIG } = createFontMap(buildId);
const FONT_FILE = fontFileForSeed(buildId);
const FONT_FAMILY = fontFamilyForSeed(buildId);

const distClient = path.resolve('dist/client');
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const SOURCE_CSS = 'https://fonts.googleapis.com/css2?family=Inter:wght@400&display=swap';

async function fetchSourceFont(): Promise<Buffer> {
  const cssResponse = await fetch(SOURCE_CSS, {
    headers: { 'User-Agent': UA },
    signal: AbortSignal.timeout(30_000),
  });
  if (!cssResponse.ok) throw new Error(`Font stylesheet returned HTTP ${cssResponse.status}`);
  const css = await cssResponse.text();
  const match = css.match(/\/\* latin \*\/\s*@font-face \{[^}]*?url\((https:[^)]+)\)/s);
  if (!match) throw new Error('[fontsub] no latin block for Inter 400');

  const fontResponse = await fetch(match[1], {
    headers: { 'User-Agent': UA },
    signal: AbortSignal.timeout(30_000),
  });
  if (!fontResponse.ok) throw new Error(`Font file returned HTTP ${fontResponse.status}`);
  return Buffer.from(await fontResponse.arrayBuffer());
}

const ot: any = (opentypePkg as any)?.parse ? opentypePkg : (opentypePkg as any)?.default;
if (!ot?.parse || !ot?.Glyph || !ot?.Font || !ot?.Path) {
  throw new Error('[fontsub] opentype.js interop failed');
}

function tableChecksum(data: Buffer): number {
  const padded = Buffer.alloc(Math.ceil(data.length / 4) * 4);
  data.copy(padded);
  let sum = 0;
  for (let i = 0; i < padded.length; i += 4) sum = (sum + padded.readUInt32BE(i)) >>> 0;
  return sum;
}

function pinTimestamps(ttf: Buffer): Buffer {
  const out = Buffer.from(ttf);
  const numTables = out.readUInt16BE(4);
  let headOff = -1;
  let headEntry = -1;
  for (let i = 0; i < numTables; i++) {
    const off = 12 + i * 16;
    if (out.subarray(off, off + 4).toString('ascii') === 'head') {
      headOff = out.readUInt32BE(off + 8);
      headEntry = off;
      break;
    }
  }
  if (headOff < 0 || headEntry < 0) throw new Error('[fontsub] no head table');
  const headLength = out.readUInt32BE(headEntry + 12);
  out.writeBigUInt64BE(1n, headOff + 20);
  out.writeBigUInt64BE(1n, headOff + 28);
  out.writeUInt32BE(0, headOff + 8);
  out.writeUInt32BE(tableChecksum(out.subarray(headOff, headOff + headLength)), headEntry + 4);
  out.writeUInt32BE((0xb1b0afba - tableChecksum(out)) >>> 0, headOff + 8);
  return out;
}

async function main() {
  const buf = await fetchSourceFont();
  const ttf = Buffer.from(await decompress(new Uint8Array(buf)));
  const base = ot.parse(ttf.buffer.slice(ttf.byteOffset, ttf.byteOffset + ttf.byteLength));

  const notdef = new ot.Glyph({
    name: '.notdef',
    unicode: 0,
    advanceWidth: 500,
    path: new ot.Path(),
  });
  const box = new ot.Path();
  box.moveTo(50, 0);
  box.lineTo(450, 0);
  box.lineTo(450, 700);
  box.lineTo(50, 700);
  box.closePath();
  notdef.path = box;

  const glyphs = [notdef];
  const seen = new Set<number>();
  for (const [original, substituted] of Object.entries(TO_SUB)) {
    const cp = (substituted as string).codePointAt(0)!;
    if (seen.has(cp)) throw new Error(`[fontsub] duplicate target U+${cp.toString(16)}`);
    seen.add(cp);
    const source = base.charToGlyph(original);
    if (!source || !source.path || source.advanceWidth <= 0 || source.path.commands.length === 0) {
      throw new Error(`[fontsub] source glyph missing for ${JSON.stringify(original)}`);
    }
    glyphs.push(
      new ot.Glyph({
        name: `u${cp.toString(16)}`,
        unicode: cp,
        advanceWidth: source.advanceWidth,
        path: source.path,
      }),
    );
  }

  const font = new ot.Font({
    familyName: FONT_FAMILY,
    styleName: 'Regular',
    unitsPerEm: base.unitsPerEm || 1000,
    ascender: base.ascender || 800,
    descender: base.descender || -200,
    glyphs,
    createdTimestamp: 1,
  });
  try {
    if (font.tables?.head) {
      font.tables.head.created = 1;
      font.tables.head.modified = 1;
    }
  } catch {}

  const outTtf = pinTimestamps(Buffer.from(font.toArrayBuffer()));
  const check = ot.parse(
    outTtf.buffer.slice(outTtf.byteOffset, outTtf.byteOffset + outTtf.byteLength),
  );
  const famName = check.names?.fontFamily?.en ?? check.names?.windows?.fontFamily?.en;
  if (famName !== FONT_FAMILY) throw new Error(`[fontsub] family mismatch: ${famName}`);
  for (const [original, substituted] of Object.entries(TO_SUB)) {
    const want = base.charToGlyph(original);
    const got = check.charToGlyph(substituted as string);
    if (!got || got.advanceWidth !== want.advanceWidth || got.path.commands.length === 0) {
      throw new Error(`[fontsub] glyph mismatch for ${JSON.stringify(original)}`);
    }
  }
  if (Object.keys(TO_SUB).length !== Object.keys(TO_ORIG).length) {
    throw new Error('[fontsub] mapping directions diverge');
  }

  const woff2 = Buffer.from(await compress(new Uint8Array(outTtf)));
  const dest = path.join(distClient, FONT_FILE.replace(/^\//, ''));
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.writeFile(dest, woff2);
  console.log(
    `[fontsub] ${FONT_FILE}: ${Object.keys(TO_SUB).length} glyphs, ${buf.length} → ${woff2.length} bytes`,
  );
}

const invokedAsScript = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedAsScript) {
  main().catch(err => {
    console.error(err);
    process.exit(1);
  });
}
