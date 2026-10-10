import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { resolveBuildSeed } from './buildConfig';

const SRC = path.resolve('src');
const PAGES = path.join(SRC, 'pages');
const BACKUP = path.resolve('node_modules/.routes-backup.json');

const ROUTES = ['new', 'browser', 'gm', 'music', 'calculator', 'ext', 'st'];

const ROUTE_WORDS = [
  'home', 'start', 'welcome', 'portal', 'window', 'stage', 'canvas',
  'dashboard', 'console', 'library', 'collection', 'gallery',
  'inbox', 'drive', 'docs', 'photos', 'notes', 'tasks',
  'files', 'projects', 'teams', 'account', 'profile', 'explore', 'discover',
  'search', 'read', 'learn', 'news', 'weather', 'maps',
  'calendar', 'tools', 'math', 'desk', 'slate', 'login', 'signup', 'help', 'art',
  'science', 'lessons', 'courses', 'class', 'kit', 'prefs', 'options',
  'config', 'panel', 'lounge', 'harbor', 'garden', 'meadow', 'cove',
  'ridge', 'trail', 'summit', 'bay', 'dune', 'reef', 'grove', 'exhibit',
  'mural', 'studio', 'policy', 'terms', 'about', 'contact', 'support', 'feedback', 'privacy', 'legal', 'faq', 'status', 'updates', 'changelog', 'roadmap',
];

const RESERVED = new Set(['api', 'i', 'index', '404', 'app', 'assets', '_astro', 'chunks']);

function pickAlias(seed: string, route: string, used: Set<string>): string {
  for (let salt = 0; ; salt++) {
    const h = crypto
      .createHash('sha256')
      .update(salt === 0 ? `${seed}:route:${route}` : `${seed}:route:${route}#${salt}`)
      .digest();
    const name = ROUTE_WORDS[h.readUInt16BE(0) % ROUTE_WORDS.length];
    if (!used.has(name) && !RESERVED.has(name)) {
      used.add(name);
      return name;
    }
  }
}

function listSource(): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(astro|ts)$/.test(entry.name)) out.push(full);
    }
  };
  walk(SRC);
  return out;
}

async function main() {
  const seed = resolveBuildSeed();
  const used = new Set<string>();
  const routeMap = new Map<string, string>();
  for (const route of ROUTES) {
    routeMap.set(route, pickAlias(seed, route, used));
  }
  console.log(
    `[routes] ${[...routeMap.entries()].map(([from, to]) => `/${from}→/${to}`).join(' ')}`,
  );

  const snapshot = new Map<string, string>();
  const renames: Array<[string, string]> = [];
  const renameDests = new Set<string>();
  try {
    for (const [route, alias] of routeMap) {
      const file = path.join(PAGES, `${route}.astro`);
      if (fs.existsSync(file)) {
        const dest = path.join(PAGES, `${alias}.astro`);
        snapshot.set(file, fs.readFileSync(file, 'utf8'));
        fs.renameSync(file, dest);
        renames.push([file, dest]);
        renameDests.add(dest);
      }
      const dir = path.join(PAGES, route);
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        const dest = path.join(PAGES, alias);
        fs.renameSync(dir, dest);
        renames.push([dir, dest]);
      }
    }

    const pattern = new RegExp(
      `(?<![\\w/.-])/(${[...routeMap.keys()].join('|')})(?![\\w-])`,
      'g',
    );
    for (const file of listSource()) {
      const code = fs.readFileSync(file, 'utf8');
      const patched = code.replace(pattern, (_m, route: string) => `/${routeMap.get(route)}`);
      if (patched !== code) {
        if (!snapshot.has(file) && !renameDests.has(file)) snapshot.set(file, code);
        fs.writeFileSync(file, patched);
      }
    }
    fs.writeFileSync(
      BACKUP,
      JSON.stringify({ snapshot: [...snapshot.entries()], renames }),
    );

    const bin = (name: string): string => path.resolve('node_modules/.bin', name);
    execSync(
      `${bin('tsx')} server/plugins/syncGames.ts && ${bin('astro')} telemetry disable && ${bin('astro')} build && ${bin('tsx')} server/plugins/publicRename.ts && ${bin('tsx')} server/plugins/fontsub.ts && ${bin('tsx')} server/plugins/obfuscate.ts`,
      { stdio: 'inherit' },
    );
  } finally {
    for (let i = renames.length - 1; i >= 0; i--) {
      const [from, to] = renames[i];
      try {
        if (fs.existsSync(to)) fs.renameSync(to, from);
      } catch (err) {
        console.error(`[routes] restore failed for ${to}: ${(err as Error).message}`);
      }
    }
    let mismatched = 0;
    for (const [file, content] of snapshot) {
      try {
        if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== content) {
          fs.writeFileSync(file, content);
          mismatched++;
        }
      } catch (err) {
        console.error(`[routes] restore failed for ${file}: ${(err as Error).message}`);
      }
    }
    try {
      fs.rmSync(BACKUP, { force: true });
    } catch {}
    console.log(
      mismatched
        ? `[routes] source restored (${mismatched} files rewritten)`
        : '[routes] source restored byte-identical',
    );
  }
}

main().catch(err => {
  console.error('[routes] build failed:', err);
  process.exit(1);
});
