import fsSync from 'fs';
import fs from 'fs/promises';
import path from 'path';
import { createHash } from 'crypto';
import { execSync } from 'child_process';

const client = path.resolve('dist/client');
const target = path.join(client, 'chunks');

function shortHash(): string {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim();
  } catch {
    return '';
  }
}

const seed = process.env.BUILD_SEED || process.env.COMMIT_HASH || shortHash() || String(Date.now());

let T_ENGINE = tokSafe('engine');
let T_PREFIX = tokSafe('prefix');
let T_GAMES = tokSafe('games');
const SW_BASE = tokSafe('sw');
let SW_FILE = `${SW_BASE}.js`;

try {
  const prev = JSON.parse(fsSync.readFileSync(path.resolve('dist/.paths.json'), 'utf8'));
  if (prev.engine?.includes('/')) [T_ENGINE] = prev.engine.split('/');
  if (prev.prefix) T_PREFIX = prev.prefix;
  if (prev.games) T_GAMES = prev.games;
  if (prev.sw) SW_FILE = prev.sw;
} catch {}

function tokSafe(salt: string, len = 6): string {
  return createHash('sha256')
    .update(seed + ':' + salt)
    .digest('base64url')
    .replace(/[-_]/g, '')
    .slice(0, len);
}

async function listFiles(dir: string, out: string[] = []): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    await Promise.all(
      entries.map(async e => {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) await listFiles(full, out);
        else out.push(full);
      }),
    );
  } catch {}
  return out;
}

function escapeReg(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function main() {
  if (!fsSync.existsSync(client)) return;

  const sysPairs: Array<[RegExp, string]> = [];

  await fs.mkdir(target, { recursive: true });
  for (const dirName of ['assets', '_astro']) {
    const dir = path.join(client, dirName);
    if (!fsSync.existsSync(dir)) continue;
    for (const entry of await fs.readdir(dir)) {
      let dest = path.join(target, entry);
      let n = 0;
      while (fsSync.existsSync(dest)) {
        const ext = path.extname(entry);
        dest = path.join(target, path.basename(entry, ext) + '-' + ++n + ext);
      }
      await fs.rename(path.join(dir, entry), dest);
    }
    await fs.rm(dir, { recursive: true, force: true });
  }

  const moves: Array<[string, string]> = [
    ['v1/engine', `${T_ENGINE}/sys`],
    ['a', T_GAMES],
  ];
  for (const [from, to] of moves) {
    const src = path.join(client, from);
    const dst = path.join(client, to);
    if (!fsSync.existsSync(src)) continue;
    await fs.mkdir(path.dirname(dst), { recursive: true });
    await fs.rename(src, dst);
  }
  try {
    await fs.rmdir(path.join(client, 'v1'));
  } catch {}

  const swFrom = path.join(client, 'sw.js');
  const SW_FILE = `${SW_BASE}.js`;
  if (fsSync.existsSync(swFrom)) await fs.rename(swFrom, path.join(client, SW_FILE));

  const sysDir = path.join(client, T_ENGINE, 'sys');
  if (fsSync.existsSync(sysDir)) {
    for (const f of await fs.readdir(sysDir)) {
      const ext = path.extname(f);
      const next = tokSafe('sys:' + f, 9) + ext;
      if (next !== f) {
        await fs.rename(path.join(sysDir, f), path.join(sysDir, next));
        sysPairs.push([
          new RegExp(`/${T_ENGINE}/sys/${escapeReg(f)}(?=["'\\s)])`, 'g'),
          `/${T_ENGINE}/sys/${next}`,
        ]);
        if (f === 'w.wasm') {
          sysPairs.push([/(["'])wasm\.wasm\.js\1/g, `$1${next}$1`]);
        }
      }
    }
  }
  const gamesDir = path.join(client, T_GAMES);
  if (fsSync.existsSync(gamesDir)) {
    for (const entry of await fs.readdir(gamesDir)) {
      const full = path.join(gamesDir, entry);
      if (!fsSync.statSync(full).isFile()) continue;
      if (entry === 'list.json' || entry.startsWith('i.')) {
        const ext = path.extname(entry);
        const next = tokSafe('games:' + entry, 9) + ext;
        await fs.rename(full, path.join(gamesDir, next));
        if (entry === 'list.json') {
          sysPairs.push([
            new RegExp(`/${T_GAMES}/${escapeReg(entry)}(?=["'\\s)])`, 'g'),
            `/${T_GAMES}/${next}`,
          ]);
        }
      }
    }
  }

  const renames: Array<[string, string]> = [];
  for (const f of await fs.readdir(target)) {
    const ext = path.extname(f);
    const next = tokSafe('chunk:' + f, 9) + ext;
    if (next !== f) {
      await fs.rename(path.join(target, f), path.join(target, next));
      renames.push([f, next]);
    }
  }

  const pairs: Array<[RegExp, string]> = [
    [/\/assets\//g, '/chunks/'],
    [/(["'\s(:])assets\//g, '$1chunks/'],
    [/\/_astro\//g, '/chunks/'],
    [/(["'\s(:])_astro\//g, '$1chunks/'],
    [/\/v1\/engine\//g, `/${T_ENGINE}/sys/`],
    [/\/v1\/(?!socket\/)/g, `/${T_PREFIX}/`],
    [/([ "'`(])\/a\//g, `$1/${T_GAMES}/`],
    [/([ "'`(])\/sw\.js/g, `$1/${SW_FILE}`],
    ...sysPairs,
  ];
  for (const [oldName, newName] of renames) {
    const esc = escapeReg(oldName);
    const bound = '(?=["\'\\s)])';
    pairs.push([
      new RegExp(`/chunks/${esc}${bound}`, 'g'),
      `/chunks/${newName}`,
    ]);
    pairs.push([
      new RegExp(`(["'])chunks/${esc}${bound}`, 'g'),
      `$1chunks/${newName}`,
    ]);
    pairs.push([new RegExp(`(["'])\\./${esc}\\1`, 'g'), `$1./${newName}$1`]);
  }

  const all = await listFiles(path.resolve('dist'));
  const isText = (f: string) => /\.(html|js|mjs|cjs|css|json|txt|svg|webmanifest)$/.test(f);
  let touched = 0;
  const GUARD = '\u0000rel\u0000';
  await Promise.all(
    all.filter(isText).map(async file => {
      const code = await fs.readFile(file, 'utf8').catch(() => null);
      if (code === null) return;
      let next = code.replace(/(\.\/)(assets|_astro)\//g, `${GUARD}$2/`);
      for (const [re, to] of pairs) next = next.replace(re, to);
      next = next.replace(
        new RegExp(`${GUARD}(assets|_astro)/`, 'g'),
        './$1/',
      );
      if (next !== code) {
        await fs.writeFile(file, next, 'utf8');
        touched++;
      }
    }),
  );

  await fs.writeFile(
    path.resolve('dist/.paths.json'),
    JSON.stringify({ engine: `${T_ENGINE}/sys`, games: T_GAMES, sw: SW_FILE, prefix: T_PREFIX }, null, 2),
  );

  const count = (await fs.readdir(target)).length;
  console.log(
    `[stealth] chunks=${count} engine=/${T_ENGINE}/sys prefix=/${T_PREFIX}/ games=/${T_GAMES}/ sw=/${SW_FILE} files-rewritten=${touched}`,
  );
}

main().catch(e => {
  console.error('[stealth] failed:', e);
  process.exit(1);
});
