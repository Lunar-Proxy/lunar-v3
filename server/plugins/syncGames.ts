// TODO: use space v2 shit
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';

const GAMES_JSON_URL = 'https://raw.githubusercontent.com/bearcattt/lunar-assets/main/games.json';
const RAW_BASE = 'https://raw.githubusercontent.com/bearcattt/lunar-assets/main';
const GAMES_FILE = 'public/a/list.json';
const ICONS_DIR = 'public/a/i';

function normalizeUrl(raw: string): string {
  const v = raw.trim();
  if (!v) return v;
  if (v.startsWith('//')) return `https:${v}`;
  if (/^https?:\/\//i.test(v)) return v;
  return `https://${v}`;
}

function normalizeIcon(logo: string): string {
  return logo.startsWith('http') ? logo : `${RAW_BASE}/${logo}`;
}

function hashName(url: string): string {
  return crypto.createHash('md5').update(url).digest('hex');
}

async function probeExtension(logoUrl: string, buf: Buffer): Promise<string> {
  const meta = await sharp(buf).metadata();
  if (meta.format === 'png') return '.png';
  if (meta.format === 'jpeg') return '.jpg';
  if (meta.format === 'webp') return '.webp';
  if (meta.format === 'heif') return '.avif';
  return path.extname(new URL(logoUrl).pathname) || '.png';
}

async function downloadIcons(gms: Array<{ icon: string }>): Promise<void> {
  fs.mkdirSync(ICONS_DIR, { recursive: true });
  let ok = 0,
    fail = 0;

  for (let i = 0; i < gms.length; i++) {
    const url = gms[i].icon;
    if (!url || url.startsWith('/')) continue;

    const hash = hashName(url);
    const base = path.join(ICONS_DIR, hash);
    const candidates = ['.png', '.jpg', '.jpeg', '.webp', '.avif'];
    const existing = candidates.map(ext => base + ext).find(p => fs.existsSync(p));

    if (existing) {
      gms[i].icon = '/a/i/' + path.basename(existing);
      ok++;
      continue;
    }

    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      const ext = await probeExtension(url, buf);
      const fpath = base + ext;
      fs.writeFileSync(fpath, buf);
      gms[i].icon = '/a/i/' + path.basename(fpath);
      ok++;
    } catch (e) {
      console.error(`[icons] FAILED [${i}]: ${url} — ${(e as Error).message}`);
      fail++;
    }
  }

  console.log(`[icons] Downloaded ${ok} icons (${fail} failed)`);
}

async function main(): Promise<void> {
  if (fs.existsSync(GAMES_FILE)) return;

  fs.mkdirSync('public/a', { recursive: true });
  const res = await fetch(GAMES_JSON_URL);
  const data = (await res.json()) as Array<{ gamename: string; url: string; logo: string }>;

  const gms = data
    .filter(g => g.gamename && g.url && !g.gamename.startsWith('[!]'))
    .map(g => ({
      name: g.gamename,
      desc: '',
      icon: normalizeIcon(g.logo),
      url: normalizeUrl(g.url),
    }));

  await downloadIcons(gms);

  fs.writeFileSync(GAMES_FILE, JSON.stringify({ gms }, null, 2) + '\n');
  console.log(`[games] Synced ${gms.length} games`);
}

main().catch(err => {
  console.error('[games] sync failed:', err);
  process.exit(1);
});
