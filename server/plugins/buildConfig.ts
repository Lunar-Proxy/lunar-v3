import { createHmac } from 'node:crypto';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const identifierAlphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';

const derive = (seed: string, label: string, length: number): number[] => {
  const output: number[] = [];
  for (let block = 0; output.length < length; block++) {
    output.push(...createHmac('sha256', seed).update(`scramjet:${label}:${block}`).digest());
  }
  return output.slice(0, length);
};

const pick = (seed: string, label: string, minimum: number, maximum: number): number =>
  minimum + (derive(seed, label, 1)[0] % (maximum - minimum + 1));

const token = (
  seed: string,
  label: string,
  length: number,
  alphabet = identifierAlphabet,
): string =>
  derive(seed, label, length)
    .map(byte => alphabet[byte % alphabet.length])
    .join('');

const containsForbiddenWord = (value: string): boolean =>
  artifactWords.some(word => value.toLowerCase().includes(word));

const safeToken = (
  seed: string,
  label: string,
  length: number,
  alphabet = identifierAlphabet,
): string => {
  for (let attempt = 0; attempt < 64; attempt++) {
    const candidate = token(seed, attempt === 0 ? label : `${label}#${attempt}`, length, alphabet);
    if (!containsForbiddenWord(candidate)) return candidate;
  }
  throw new Error(`Unable to generate clean token for ${label}`);
};

const variableToken = (
  seed: string,
  label: string,
  minimum: number,
  maximum: number,
  alphabet = identifierAlphabet,
): string => safeToken(seed, label, pick(seed, `${label}:length`, minimum, maximum), alphabet);

const hexToken = (seed: string, label: string, bytes: number): string =>
  derive(seed, label, bytes)
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');

type CoverProfile = {
  provider: string;
  assetPrefix: string;
  worker: string;
  route: string;
  stream: (segment: string) => string;
  api: (segment: string) => string;
};

const coverProfiles: CoverProfile[] = [
  {
    provider: 'firebase',
    assetPrefix: '/static',
    worker: 'firebase-messaging-sw.js',
    route: 'o',
    stream: segment => `/google.firestore.v1.Firestore/Listen/${segment}/`,
    api: segment => `/v1/projects/${segment}/installations`,
  },
  {
    provider: 'aws',
    assetPrefix: '/static',
    worker: 'service-worker.js',
    route: 'assets',
    stream: segment => `/graphql/realtime/${segment}/`,
    api: segment => `/prod/${segment}/session`,
  },
  {
    provider: 'azure',
    assetPrefix: '/dist',
    worker: 'service-worker.js',
    route: 'blob',
    stream: segment => `/client/hubs/${segment}/`,
    api: segment => `/${segment}/oauth2/v2.0/token`,
  },
  {
    provider: 'cloudflare',
    assetPrefix: '/_app/immutable',
    worker: 'sw.js',
    route: 'cdn',
    stream: segment => `/api/room/${segment}/websocket/`,
    api: segment => `/api/${segment}/session`,
  },
  {
    provider: 'gcp',
    assetPrefix: '/static',
    worker: 'sw.js',
    route: 'download',
    stream: segment => `/v1/${segment}/streamingPull/`,
    api: segment => `/v1/projects/${segment}/locations`,
  },
  {
    provider: 'vercel',
    assetPrefix: '/_next/static',
    worker: 'sw.js',
    route: 'edge',
    stream: segment => `/v1/${segment}/events/`,
    api: segment => `/api/${segment}/edge-config`,
  },
  {
    provider: 'netlify',
    assetPrefix: '/static',
    worker: 'sw.js',
    route: 'cdn',
    stream: segment => `/.netlify/functions/${segment}/`,
    api: segment => `/.netlify/identity/${segment}`,
  },
  {
    provider: 'deno',
    assetPrefix: '/static',
    worker: 'sw.js',
    route: 'deploy',
    stream: segment => `/v1/${segment}/events/`,
    api: segment => `/v1/${segment}/tokens`,
  },
  {
    provider: 'fly',
    assetPrefix: '/static',
    worker: 'sw.js',
    route: 'machines',
    stream: segment => `/v1/${segment}/machines/`,
    api: segment => `/v1/apps/${segment}`,
  },
  {
    provider: 'render',
    assetPrefix: '/static',
    worker: 'sw.js',
    route: 'cdn',
    stream: segment => `/v1/${segment}/events/`,
    api: segment => `/v1/services/${segment}`,
  },
];

export const artifactWords = [
  'scramjet',
  'scram',
  'wisp',
  'epoxy',
  'libcurl',
  'mercuryworkshop',
  'ultraviolet',
  'rawproxy',
  'proxy-transports',
  'bare',
  'proxy',
  'settransport',
  'workerconnection',
];

export const caseSensitiveArtifactWords = new Set(['proxy']);

export function createArtifactVocabulary(seed: string, attempt = 0): Record<string, string> {
  return Object.fromEntries(
    artifactWords.map(word => [
      word,
      `_${token(seed, `artifact-${word}-${attempt}`, word.length - 1)}`,
    ]),
  );
}

export type FrameConfig = {
  version: 2;
  key: string;
  tag: string;
  headerLength: number;
  nonceLength: number;
  headerCursor: number;
  paddingMinimum: number;
  paddingMaximum: number;
  padMode: 'prefix' | 'suffix' | 'split';
  keyStep: number;
  nonceStep: number;
};

export type LunarBuildConfig = {
  buildId: string;
  provider: string;
  network: { path: string; handoffPath: string; frame: FrameConfig };
  prefix: string;
  engineDir: string;
  sw: string;
};

export function createBuildConfig(seed: string): LunarBuildConfig {
  if (!seed) throw new Error('LUNAR_BUILD_SEED is required');
  const generated = (label: string, minimum = 10, maximum = 18) =>
    variableToken(seed, label, minimum, maximum);
  const cover = coverProfiles[pick(seed, 'cover-profile', 0, coverProfiles.length - 1)];
  const nonceLength = pick(seed, 'network-nonce-length', 8, 16);
  const headerLength = pick(seed, 'network-header-length', nonceLength + 12, nonceLength + 32);
  const metadataLength = nonceLength + 6;
  const paddingMinimum = pick(seed, 'network-padding-minimum', 0, 7);
  const buildId = generated('build-id', 14, 22);
  return {
    buildId,
    provider: cover.provider,
    prefix: `/${cover.route}/${generated('route-prefix', 10, 14)}/`,
    engineDir: `${cover.assetPrefix}/${buildId}/`,
    sw: `/${cover.worker}`,
    network: {
      path: cover.stream(generated('network-path', 12, 22)),
      handoffPath: cover.api(generated('handoff-path', 10, 18)),
      frame: {
        version: 2,
        key: hexToken(seed, 'network-codec', pick(seed, 'network-key-bytes', 24, 48)),
        tag: hexToken(seed, 'network-tag', 4),
        headerLength,
        nonceLength,
        headerCursor: pick(seed, 'network-metadata-offset', 1, headerLength - metadataLength),
        paddingMinimum,
        paddingMaximum: paddingMinimum + pick(seed, 'network-padding-range', 8, 31),
        padMode: (['prefix', 'suffix', 'split'] as const)[
          pick(seed, 'network-padding-placement', 0, 2)
        ],
        keyStep: pick(seed, 'network-key-stride', 1, 15),
        nonceStep: pick(seed, 'network-nonce-stride', 1, 7),
      },
    },
  };
}

let gitSeed: string | null = null;

function engineSeed(): string {
  const parts: string[] = [];
  for (const name of [
    '@mercuryworkshop/scramjet',
    '@mercuryworkshop/scramjet-controller',
    '@mercuryworkshop/scramjet-utils',
  ]) {
    try {
      const manifest = JSON.parse(
        fs.readFileSync(path.join(PROJECT_ROOT, 'node_modules', name, 'package.json'), 'utf8'),
      );
      parts.push(`${name}@${manifest.version}`);
    } catch {
      
    }
  }
  return parts.join(',');
}

export function resolveBuildSeed(): string {
  if (process.env.LUNAR_BUILD_SEED) return process.env.LUNAR_BUILD_SEED;
  if (gitSeed) return gitSeed;
  const engines = engineSeed();
  try {
    const hash = execSync('git rev-parse HEAD').toString().trim();
    if (hash) return (gitSeed = `${hash}|${engines}`);
  } catch {}
  return `lunar|${engines}`;
}

let cached: LunarBuildConfig | null = null;
let cachedSeed: string | null = null;

export function getBuildConfig(): LunarBuildConfig {
  const seed = resolveBuildSeed();
  if (!cached || cachedSeed !== seed) {
    cachedSeed = seed;
    cached = createBuildConfig(seed);
  }
  return cached;
}

export type LunarBuildManifest = {
  buildId: string;
  provider: string;
  wispPaths: string[];
  frame: FrameConfig;
  frameEnabled: boolean;
  vocabulary: Record<string, string>;
  prefix: string;
  engineDir: string;
  engine: { core: string; wasm: string; controller: string; controllerSw: string; inject: string };
  sw: string;
  routeAliases?: Record<string, string>;
};

export const MANIFEST_PATH = path.join(PROJECT_ROOT, 'dist/.lunar-build.json');

export const FRAME_ENABLED = true;

function collisionFreeVocabulary(seed: string): Record<string, string> {
  for (let attempt = 0; attempt < 64; attempt++) {
    const candidate = createArtifactVocabulary(seed, attempt);
    const tokens = Object.values(candidate);
    if (new Set(tokens.map(t => t.toLowerCase())).size !== tokens.length) continue;
    return candidate;
  }
  throw new Error('Could not derive collision-free artifact vocabulary');
}

export const engineNamePool = [
  'main',
  'vendor',
  'runtime',
  'client',
  'polyfills',
  'app',
  'common',
  'shared',
  'module',
  'core',
  'utils',
  'store',
  'query',
  'hooks',
  'format',
  'index',
  'entry',
  'bundle',
  'chunk',
  'page',
  'layout',
  'loader',
  'helper',
  'lib',
] as const;

let cachedManifest: LunarBuildManifest | null = null;

export function getBuildManifest(): LunarBuildManifest {
  if (cachedManifest) return cachedManifest;
  const seed = resolveBuildSeed();
  const config = getBuildConfig();
  const engine = (file: string) => `${config.engineDir}${file}`;
  const usedEngineNames = new Set<string>();
  const enginePool = engineNamePool;
  const engineName = (label: string, ext: string): string => {
    for (let salt = 0; ; salt++) {
      const base =
        enginePool[
          derive(seed, `engine-file-${label}${salt ? `#${salt}` : ''}`, 1)[0] % enginePool.length
        ];
      if (!usedEngineNames.has(base)) {
        usedEngineNames.add(base);
        return `${base}${ext}`;
      }
    }
  };
  const manifest: LunarBuildManifest = {
    buildId: config.buildId,
    provider: config.provider,
    wispPaths: [config.network.path],
    frame: config.network.frame,
    frameEnabled: FRAME_ENABLED,
    vocabulary: collisionFreeVocabulary(seed),
    prefix: config.prefix,
    engineDir: config.engineDir,
    engine: {
      core: engine(engineName('core', '.js')),
      wasm: engine(engineName('wasm', '.wasm')),
      controller: engine(engineName('controller', '.js')),
      controllerSw: engine(engineName('controller-sw', '.js')),
      inject: engine(engineName('inject', '.js')),
    },
    sw: config.sw,
  };
  const urls = [
    manifest.prefix,
    manifest.engineDir,
    ...Object.values(manifest.engine),
    manifest.sw,
    ...manifest.wispPaths,
  ];
  for (const url of urls) {
    if (url.replace('https://', '').includes('//')) {
      throw new Error(`[lunar-build] malformed path: ${url}`);
    }
  }
  cachedManifest = manifest;
  return manifest;
}

export function getVirtualWasmPath(manifest: LunarBuildManifest = getBuildManifest()): string {
  return `${path.basename(manifest.engine.wasm)}.js`;
}

export function getBuildDefines(): Record<string, string> {
  const manifest = getBuildManifest();
  return {
    __LUNAR_WISP_PATH__: JSON.stringify(manifest.wispPaths[0]),
    __LUNAR_BUILD_ID__: JSON.stringify(manifest.buildId),
    __LUNAR_FRAME__: JSON.stringify(manifest.frame),
    __LUNAR_FRAME_ENABLED__: JSON.stringify(manifest.frameEnabled),
    __LUNAR_PREFIX__: JSON.stringify(manifest.prefix),
    __LUNAR_ENGINE_CORE__: JSON.stringify(manifest.engine.core),
    __LUNAR_ENGINE_WASM__: JSON.stringify(manifest.engine.wasm),
    __LUNAR_ENGINE_CONTROLLER__: JSON.stringify(manifest.engine.controller),
    __LUNAR_ENGINE_SW__: JSON.stringify(manifest.engine.controllerSw),
    __LUNAR_ENGINE_INJECT__: JSON.stringify(manifest.engine.inject),
    __LUNAR_VIRTUAL_WASM__: JSON.stringify(getVirtualWasmPath(manifest)),
    __LUNAR_SW__: JSON.stringify(manifest.sw),
  };
}

export function loadBuildManifest(): LunarBuildManifest | null {
  if (!fs.existsSync(MANIFEST_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) as LunarBuildManifest;
  } catch (error) {
    console.warn(
      `[lunar-build] ignoring unreadable manifest at ${MANIFEST_PATH}: ${(error as Error).message}`,
    );
    return null;
  }
}

export function lunarBuildManifest(): any {
  let written = false;
  return {
    name: 'lunar-build-manifest',
    apply: 'build',
    config(): any {
      return { define: getBuildDefines() };
    },
    closeBundle() {
      if (written) return;
      written = true;
      try {
        fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
        fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(getBuildManifest(), null, 2)}\n`);
        console.log(`[lunar-build] manifest → ${MANIFEST_PATH}`);
      } catch (err) {
        console.warn('[lunar-build] manifest write failed:', (err as Error).message);
      }
    },
  };
}
