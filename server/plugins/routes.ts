import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import { MANIFEST_PATH, resolveBuildSeed } from './buildConfig';

const SRC = path.resolve('src');
const PAGES = path.join(SRC, 'pages');
const BACKUP = path.resolve('node_modules/.routes-backup.json');
const BUILD_LOCK = path.resolve('node_modules/.lunar-build.lock');
let activeChild: ChildProcess | null = null;
let interrupted = false;
let interruptExitCode = 130;

function acquireBuildLock(): void {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(BUILD_LOCK, String(process.pid), { flag: 'wx' });
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      const owner = Number(fs.readFileSync(BUILD_LOCK, 'utf8').trim());
      let alive = false;
      if (Number.isInteger(owner) && owner > 0) {
        try {
          process.kill(owner, 0);
          alive = true;
        } catch {}
      }
      if (alive) {
        throw new Error(`Another Lunar build is already running (pid ${owner}).`);
      }
      if (fs.readFileSync(BUILD_LOCK, 'utf8').trim() !== String(owner)) continue;
      fs.rmSync(BUILD_LOCK, { force: true });
    }
  }
  throw new Error('Could not acquire the Lunar build lock.');
}

function releaseBuildLock(): void {
  try {
    if (fs.readFileSync(BUILD_LOCK, 'utf8').trim() === String(process.pid)) {
      fs.rmSync(BUILD_LOCK, { force: true });
    }
  } catch {}
}

const ROUTES = ['new', 'browser', 'gm4', 'chii', 'launcher'];

const ROUTE_WORDS = [
  'home',
  'index',
  'start',
  'welcome',
  'main',
  'about',
  'info',
  'overview',
  'explore',
  'discover',
  'browse',
  'directory',
  'portal',
  'hub',
  'features',
  'feature',
  'products',
  'product',
  'services',
  'solutions',
  'platform',
  'tools',
  'resources',
  'templates',
  'examples',
  'demo',
  'preview',
  'showcase',
  'highlights',
  'benefits',
  'integrations',
  'compare',
  'comparison',
  'use-cases',
  'how-it-works',
  'whats-new',
  'get-started',
  'pricing',
  'plans',
  'free',
  'premium',
  'pro',
  'plus',
  'business',
  'enterprise',
  'subscriptions',
  'upgrade',
  'membership',
  'offers',
  'learn',
  'learning',
  'guides',
  'guide',
  'tutorials',
  'tutorial',
  'documentation',
  'docs',
  'reference',
  'knowledge',
  'articles',
  'blog',
  'news',
  'updates',
  'announcements',
  'insights',
  'research',
  'education',
  'academy',
  'courses',
  'lessons',
  'getting-started',
  'quickstart',
  'basics',
  'introduction',
  'help',
  'support',
  'faq',
  'faqs',
  'questions',
  'answers',
  'help-center',
  'support-center',
  'troubleshooting',
  'common-questions',
  'contact',
  'feedback',
  'status',
  'uptime',
  'maintenance',
  'company',
  'our-story',
  'our-team',
  'team',
  'mission',
  'vision',
  'values',
  'careers',
  'jobs',
  'hiring',
  'partners',
  'partnerships',
  'press',
  'newsroom',
  'media-kit',
  'brand',
  'branding',
  'testimonials',
  'reviews',
  'customers',
  'success-stories',
  'case-studies',
  'privacy',
  'privacy-policy',
  'terms',
  'terms-of-service',
  'terms-and-conditions',
  'legal',
  'cookies',
  'cookie-policy',
  'accessibility',
  'disclaimer',
  'copyright',
  'licenses',
  'guidelines',
  'policies',
  'security',
  'trust',
  'compliance',
  'transparency',
  'changelog',
  'roadmap',
  'releases',
  'release-notes',
  'versions',
  'history',
  'milestones',
  'progress',
  'beta',
  'early-access',
  'coming-soon',
  'planned',
  'upcoming',
  'latest',
  'categories',
  'topics',
  'collections',
  'popular',
  'featured',
  'recommended',
  'trending',
  'new',
  'all',
  'more',
  'details',
  'summary',
  'general',
  'options',
  'settings',
  'preferences',
  'customize',
  'appearance',
  'themes',
  'layout',
  'navigation',
  'sitemap',
  'archive',
  'calculator',
  'converter',
  'generator',
  'checker',
  'validator',
  'formatter',
  'playground',
  'sandbox',
  'utilities',
  'toolkit',
  'lab',
  'workspace',
  'dashboard',
  'why-us',
  'why-choose-us',
  'what-we-do',
  'who-we-are',
  'our-work',
  'our-approach',
  'our-process',
  'our-history',
  'our-mission',
  'our-values',
  'our-services',
  'our-solutions',
  'our-products',
  'what-is',
  'how-to',
  'start-here',
  'learn-more',
  'read-more',
  'see-more',
  'view-all',
  'explore-more',
  'discover-more',
  'find-out-more',
  'best-practices',
  'tips',
  'tips-and-tricks',
  'resources-center',
  'product-updates',
  'site-updates',
  'system-status',
  'service-status',
  'community-guidelines',
  'acceptable-use',
  'acceptable-use-policy',
  'data-policy',
  'cookie-settings',
  'accessibility-statement',
  'site-map',
];

const RESERVED = new Set([
  'api',
  'i',
  'index',
  '404',
  'app',
  'assets',
  '_astro',
  'chunks',
  'error',
  'browser',
]);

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
      else if (/\.(astro|ts|html)$/.test(entry.name)) out.push(full);
    }
  };
  walk(SRC);
  return out;
}

function relocate(file: string, renames: Array<[string, string]>): string {
  for (const [source, destination] of renames) {
    if (file === source) return destination;
    const prefix = source + path.sep;
    if (file.startsWith(prefix)) return path.join(destination, file.slice(prefix.length));
  }
  return file;
}

type BuildBackup = {
  snapshot: Array<[string, string]>;
  renames: Array<[string, string]>;
};

function restoreBackup(): void {
  if (!fs.existsSync(BACKUP)) return;
  const backup = JSON.parse(fs.readFileSync(BACKUP, 'utf8')) as BuildBackup;
  const failures: string[] = [];

  for (let i = backup.renames.length - 1; i >= 0; i--) {
    const [source, destination] = backup.renames[i];
    if (!fs.existsSync(destination)) continue;
    if (fs.existsSync(source)) {
      failures.push(`cannot restore ${source}: both source and build alias exist`);
      continue;
    }
    try {
      fs.mkdirSync(path.dirname(source), { recursive: true });
      fs.renameSync(destination, source);
    } catch (error) {
      failures.push(`cannot restore ${source}: ${(error as Error).message}`);
    }
  }

  for (const [file, contents] of backup.snapshot) {
    try {
      if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== contents) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, contents);
      }
    } catch (error) {
      failures.push(`cannot restore ${file}: ${(error as Error).message}`);
    }
  }

  if (failures.length) {
    throw new AggregateError(failures, `Build source restore failed; backup retained at ${BACKUP}`);
  }
  fs.rmSync(BACKUP, { force: true });
  console.log('[routes] source restored');
}

function canAccessAs(target: string, uid: number, gid: number): boolean {
  if (uid === 0) return true;
  let current = path.resolve(target);
  while (true) {
    const stats = fs.statSync(current);
    const execBit = stats.uid === uid ? 0o100 : stats.gid === gid ? 0o010 : 0o001;
    if ((stats.mode & execBit) === 0) return false;
    const parent = path.dirname(current);
    if (parent === current) return true;
    current = parent;
  }
}

function runStep(command: string, args: string[]): Promise<void> {
  if (interrupted) return Promise.reject(new Error('Build interrupted'));

  return new Promise((resolve, reject) => {
    const executable = path.resolve('node_modules/.bin', command);
    const owner = fs.statSync(process.cwd());
    const dropPrivileges =
      process.platform !== 'win32' &&
      process.getuid?.() === 0 &&
      canAccessAs(executable, owner.uid, owner.gid);
    const child = spawn(executable, args, {
      cwd: process.cwd(),
      stdio: 'inherit',
      detached: process.platform !== 'win32',
      ...(dropPrivileges ? { uid: owner.uid, gid: owner.gid } : {}),
    });
    activeChild = child;

    child.once('error', error => {
      activeChild = null;
      reject(error);
    });
    child.once('close', (code, signal) => {
      activeChild = null;
      if (interrupted) {
        reject(new Error('Build interrupted'));
      } else if (code === 0) {
        resolve();
      } else {
        reject(
          new Error(
            `${command} ${args.join(' ')} exited ${signal ? `on ${signal}` : `with code ${code}`}`,
          ),
        );
      }
    });
  });
}

async function main() {
  const handleSignal = (signal: NodeJS.Signals) => {
    interrupted = true;
    interruptExitCode = signal === 'SIGTERM' ? 143 : 130;
    const pid = activeChild?.pid;
    if (!pid) return;
    try {
      if (process.platform === 'win32') activeChild?.kill(signal);
      else process.kill(-pid, signal);
    } catch {
      activeChild?.kill(signal);
    }
  };
  const handleInterrupt = () => handleSignal('SIGINT');
  const handleTerminate = () => handleSignal('SIGTERM');
  process.on('SIGINT', handleInterrupt);
  process.on('SIGTERM', handleTerminate);

  acquireBuildLock();
  process.once('exit', releaseBuildLock);

  try {
    if (fs.existsSync(BACKUP)) {
      console.warn('[routes] recovering source files from an interrupted build');
      restoreBackup();
    }

    const seed = process.env.LUNAR_BUILD_SEED || resolveBuildSeed();
    process.env.LUNAR_BUILD_SEED = seed;
    const used = new Set([
      ...ROUTES,
      ...fs.readdirSync(PAGES).map(name => name.replace(/\.astro$/, '')),
    ]);
    const routeMap = new Map<string, string>();
    for (const route of ROUTES) {
      routeMap.set(route, pickAlias(seed, route, used));
    }
    console.log(
      `[routes] ${[...routeMap.entries()].map(([from, to]) => `/${from}→/${to}`).join(' ')}`,
    );

    const snapshot = new Map(listSource().map(file => [file, fs.readFileSync(file, 'utf8')]));
    const renames: Array<[string, string]> = [];
    for (const [route, alias] of routeMap) {
      const file = path.join(PAGES, `${route}.astro`);
      const dir = path.join(PAGES, route);
      const fileDest = path.join(PAGES, `${alias}.astro`);
      const dirDest = path.join(PAGES, alias);
      if (fs.existsSync(file) && fs.existsSync(fileDest)) {
        throw new Error(`Route alias would overwrite ${fileDest}`);
      }
      if (fs.existsSync(dir) && fs.existsSync(dirDest)) {
        throw new Error(`Route alias would overwrite ${dirDest}`);
      }
      if (fs.existsSync(file)) renames.push([file, fileDest]);
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) renames.push([dir, dirDest]);
    }

    const temporaryBackup = `${BACKUP}.${process.pid}.tmp`;
    fs.mkdirSync(path.dirname(BACKUP), { recursive: true });
    fs.writeFileSync(temporaryBackup, JSON.stringify({ snapshot: [...snapshot], renames }));
    fs.renameSync(temporaryBackup, BACKUP);

    let buildError: unknown;
    try {
      for (const [source, destination] of renames) {
        fs.renameSync(source, destination);
      }

      const pattern = new RegExp(
        `(?<![\\w/.-])/(${[...routeMap.keys()].join('|')})(?![\\w-])`,
        'g',
      );
      const snapshotByPath = new Map<string, string>();
      for (const [file, code] of snapshot) snapshotByPath.set(relocate(file, renames), code);
      for (const file of listSource()) {
        const code = snapshotByPath.get(file) ?? fs.readFileSync(file, 'utf8');
        const patched = code.replace(pattern, (_m, route: string) => `/${routeMap.get(route)}`);
        if (patched !== code) fs.writeFileSync(file, patched);
      }

      const steps: Array<[string, string[]]> = [
        ['tsx', ['server/plugins/syncGames.ts']],
        ['astro', ['telemetry', 'disable']],
        ['astro', ['build']],
        ['tsx', ['server/plugins/buildShellModule.ts']],
        ['tsx', ['server/plugins/relativePreload.ts']],
        ['tsx', ['server/plugins/renameGameLabels.ts']],
        ['tsx', ['server/plugins/publicRename.ts']],
        ['tsx', ['server/plugins/fontsub.ts']],
        ['tsx', ['server/plugins/obfuscate.ts']],
      ];
      for (const [command, args] of steps) {
        await runStep(command, args);
        if (command === 'astro' && args[0] === 'build') {
          const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) as Record<
            string,
            unknown
          >;
          manifest.routeAliases = Object.fromEntries(routeMap);
          fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
        }
      }
    } catch (error) {
      buildError = error;
      throw error;
    } finally {
      try {
        restoreBackup();
      } catch (restoreError) {
        if (buildError) {
          throw new AggregateError(
            [buildError, restoreError],
            'Build failed and restoring source files also failed',
          );
        }
        throw restoreError;
      } finally {
        process.off('SIGINT', handleInterrupt);
        process.off('SIGTERM', handleTerminate);
      }
    }
  } finally {
    process.off('SIGINT', handleInterrupt);
    process.off('SIGTERM', handleTerminate);
  }
}

main().catch(err => {
  console.error('[routes] build failed:', err);
  process.exitCode = interrupted ? interruptExitCode : 1;
});
