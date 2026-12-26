import fastifyCompress from '@fastify/compress';
import fastifyHelmet from '@fastify/helmet';
import fastifyMiddie from '@fastify/middie';
import fastifyStatic from '@fastify/static';
import type { FastifyStaticOptions } from '@fastify/static';
import type { FastifyReply } from 'fastify';
import chalk from 'chalk';
import Fastify from 'fastify';
import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { version } from './package.json' with { type: 'json' };
import { findProvider } from './server/index/cloud';
import { coverHeaders } from './server/index/cover';
import {
  gateCookieHeader,
  hasGateCookie,
  shouldGate,
  stripClientScripts,
} from './server/index/gate';
import { Mrrowisp } from 'mrrowisp';
import { getBuildConfig, loadBuildManifest } from './server/plugins/buildConfig';
import { getGames } from './server/games';
import { gameKey } from './src/utils/games/gameCatalog';
import { createFramedWispRouter } from './server/plugins/framedWisp';
import { createChiiUpgradeRouter } from './server/plugins/chii';
import { routeUpgrade } from './src/utils/upgrade-router';
import { createAuthRelay } from '@nightnetwork/night-plus/server';
import { extraNightAuthFastify } from './server/index/nightAuth';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 8080;

const SW_FILES = new Set(['sw.js', 'service-worker.js', 'firebase-messaging-sw.js']);
const HASHED_ASSET =
  /(?:[/]|[.\-_])[a-z0-9_-]{8,}\.(js|mjs|css|sty|woff2?|png|jpe?g|svg|webp|gif|wasm|avif|map)$/i;
const HTML_FILE = /\.(?:html?|astro)$/i;
const FONT_FILE = /\.(?:woff2?|ttf|otf)$/i;
const IMAGE_FILE = /\.(?:png|jpe?g|webp|gif|svg|ico|avif)$/i;
const JSON_FILE = /\.json$/i;

const TRUSTED_PROXIES = ['127.0.0.1', '::1'];

const wisp = new Mrrowisp({
  port: 6101,
  allowTCP: true,
  allowUDP: true,
  allowDirectIP: false,
  allowPrivateIPs: false,
  allowLoopbackIPs: false,
  enableV2: true,
  enableTwisp: false,
  tcpNoDelay: true,
  tcpBufferSize: 65535,
  bufferRemainingLength: 1 << 20,
  websocketPermessageDeflate: false,
  dnsServers: ['1.1.1.3', '1.0.0.3'],
  dnsMethod: 'resolve',
  dnsResultOrder: 'ipv4first',
  parseRealIP: true,
  trustedProxies: TRUSTED_PROXIES,
  trustedHeaders: ['CF-Connecting-IP', 'X-Forwarded-For', 'X-Real-IP'],
  maxMessageSize: 4 * 1024 * 1024,
  logLevel: 'info',
  bandwidthLimitKbps: 200 * 1024,
  connectionsLimitPerIP: 600,
  connectionWindowSeconds: 10,
  floodProtection: {
    enabled: true,
    maxConnectsPerSourceIPPerSecond: 200,
    maxConnectsPerDestPerSecond: 32,
    maxConnectsPerDestPerMinute: 600,
    maxInFlightSyns: 4096,
    maxConcurrentStreamsPerConnection: 512,
    maxConcurrentConnections: 8192,
    synFloodSignature: {
      enabled: true,
      windowMs: 2000,
      minSamples: 64,
      failedHandshakeRatio: 0.8,
    },
    wsCloseAfterViolations: 24,
    logBlockedDials: false,
  },

  reputation: {
    enabled: true,
    storePath: 'server/reputation.json',
    saveIntervalSeconds: 60,
    scoreDecayPerHour: 2,
    evictAfterDays: 14,
    thresholds: {
      warn: 30,
      throttle: 70,
      strict: 110,
    },
    weights: {
      privateEgress: 25,
      synSignature: 30,
      twispNoAuth: 50,
      burstRate: 4,
      successfulStream: -3,
      requestKnownBadDest: 4,
    },
    destinationWeights: {
      privateEgress: 25,
      synSignature: 35,
      distinctSourcesEscalation: 1,
    },
  },

  staticDir: '',

  blacklist: { hostnames: [], ports: [] },
  whitelist: { hostnames: [], ports: [] },
});

await wisp.start();

async function ensureBuild() {
  const entry = path.join(__dirname, 'dist/server/entry.mjs');

  if (fs.existsSync(entry)) {
    console.log(chalk.gray('Using existing build'));
    return;
  }

  console.log(chalk.yellow('Building...'));
  let packageManager = 'npm';
  try {
    execSync('pnpm --version', { cwd: __dirname, stdio: 'ignore' });
    packageManager = 'pnpm';
  } catch {}
  try {
    execSync(`${packageManager} run build`, { cwd: __dirname, stdio: 'inherit' });
    console.log(chalk.green('Done'));
  } catch (error) {
    console.error(chalk.red('Build failed:'), error);
    try {
      void wisp.stop();
    } catch {}
    process.exit(1);
  }
}

await ensureBuild();

const startupManifest = loadBuildManifest();
const frameConfig = startupManifest?.frame ?? getBuildConfig().network.frame;
const routeFramedWisp = createFramedWispRouter(
  () => (wisp as any).processPorts?.[0],
  frameConfig,
  TRUSTED_PROXIES,
);
const routeChiiUpgrade = createChiiUpgradeRouter(
  startupManifest?.routeAliases?.chii ? `/${startupManifest.routeAliases.chii}/` : '/chii/',
);

const app = Fastify({
  routerOptions: {
    ignoreDuplicateSlashes: true,
    ignoreTrailingSlash: true,
  },
  serverFactory: handler => {
    const server = createServer();
    const requestHandler = (req: any, res: any) => handler(req, res);
    const manifest = loadBuildManifest();
    const paths = manifest?.wispPaths ?? [getBuildConfig().network.path];
    const builds = paths.map(wispPath => ({
      network: { path: wispPath },
    }));
    if (manifest)
      console.log(`[wisp] realtime path: ${manifest.wispPaths[0]} (${manifest.provider} cover)`);
    const upgradeHandler = (req: any, socket: any, head: any) => {
      if (routeChiiUpgrade(req, socket, head)) return;
      routeUpgrade(
        req.url,
        builds,
        () => routeFramedWisp(req, socket, head),
        () => socket.destroy(),
      );
    };

    server.on('request', requestHandler);
    server.on('upgrade', upgradeHandler);

    return server;
  },
});

app.setErrorHandler((err, req, reply) => {
  const error = err as { statusCode?: number; name?: string; message?: string };
  const status =
    error.statusCode && error.statusCode >= 400 && error.statusCode < 600 ? error.statusCode : 500;
  if (status >= 500) console.error('[err]', req.url, err);
  reply.status(status).send({
    statusCode: status,
    error: status >= 500 ? 'Internal Server Error' : error.name || 'Request Error',
    message: status >= 500 ? 'Internal Server Error' : error.message,
  });
});

await app.register(fastifyCompress, {
  encodings: ['br', 'gzip', 'deflate'],
});

await app.register(fastifyHelmet, {
  crossOriginEmbedderPolicy: { policy: 'credentialless' },
  crossOriginOpenerPolicy: true,
  contentSecurityPolicy: false,
  xPoweredBy: false,
});

await app.register(fastifyMiddie);

const nightRelay = createAuthRelay({ prefix: '/night-auth' });
app.all('/night-auth/login/mfa', { bodyLimit: 8 * 1024 * 1024 }, extraNightAuthFastify());
app.all('/night-auth/passkey/*', { bodyLimit: 8 * 1024 * 1024 }, extraNightAuthFastify());
app.all('/night-auth/*', { bodyLimit: 8 * 1024 * 1024 }, nightRelay.fastify());

app.use((_req: any, res: any, next: any) => {
  const headers = coverHeaders(startupManifest?.provider);
  if (headers) {
    for (const [name, value] of Object.entries(headers)) {
      try {
        res.setHeader(name, value);
      } catch {}
    }
  }
  next();
});

const staticFileOptions: FastifyStaticOptions = {
  decorateReply: true,
  setHeaders(reply: FastifyReply, filePath: string) {
    const serviceWorker = SW_FILES.has(path.basename(filePath));
    const hashed = HASHED_ASSET.test(filePath);
    let cacheControl: string;
    if (HTML_FILE.test(filePath) || serviceWorker) {
      cacheControl = 'no-cache, no-store, must-revalidate';
    } else if (FONT_FILE.test(filePath)) {
      cacheControl = hashed
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=86400, stale-while-revalidate=604800';
    } else if (IMAGE_FILE.test(filePath)) {
      cacheControl = 'public, max-age=86400, stale-while-revalidate=604800';
    } else if (JSON_FILE.test(filePath)) {
      cacheControl = 'public, max-age=300, stale-while-revalidate=86400';
    } else if (hashed) {
      cacheControl = 'public, max-age=31536000, immutable';
    } else {
      cacheControl = 'no-cache, no-store, must-revalidate';
    }
    reply.header('Cache-Control', cacheControl);
    if (filePath.endsWith('.sty')) reply.type('text/css; charset=utf-8');
    if (filePath.endsWith('.svgz')) {
      reply.header('Content-Encoding', 'gzip');
      reply.type('image/svg+xml');
    }
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'SAMEORIGIN');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  },
  root: path.join(__dirname, 'dist/client'),
  wildcard: false,
};

app.get('/api/resolve', async (request: any, reply: FastifyReply) => {
  const key = String(request.query?.k ?? '');
  const game = key ? getGames().find(entry => gameKey(entry.name) === key) : null;
  if (!game) return reply.code(404).send({});
  return reply
    .header('cache-control', 'private, max-age=300')
    .send({ url: game.url, icon: game.icon });
});

await app.register(fastifyStatic, staticFileOptions);

let coverCache: { at: number; html: string | null } | null = null;
let coverPending: Promise<string | null> | null = null;
const coverToken = randomBytes(16).toString('hex');

async function coverDocument(): Promise<string | null> {
  const ttl = coverCache?.html === null ? 10_000 : 60_000;
  if (coverCache && Date.now() - coverCache.at < ttl) return coverCache.html;
  if (coverPending) return coverPending;
  coverPending = (async (): Promise<string | null> => {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/`, {
        signal: AbortSignal.timeout(5000),
        headers: {
          'user-agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36',
          'sec-ch-ua': '"Chromium";v="158", "Google Chrome";v="158", "Not-A.Brand";v="24"',
          'sec-ch-ua-platform': '"macOS"',
          'accept-language': 'en-US,en;q=0.9',
          'sec-fetch-mode': 'navigate',
          'sec-fetch-dest': 'document',
          accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'x-cover-token': coverToken,
        },
      });
      if (!response.ok) {
        coverCache = { at: Date.now(), html: null };
        return null;
      }
      const html = stripClientScripts(await response.text());
      coverCache = { at: Date.now(), html };
      return html;
    } catch {
      coverCache = { at: Date.now(), html: null };
      return null;
    } finally {
      coverPending = null;
    }
  })();
  return coverPending;
}

app.use((req: any, res: any, next: any) => {
  if (req.headers?.['x-cover-token'] === coverToken) return next();
  const url = String(req.url ?? '/');
  if (url === '/night-auth' || url.startsWith('/night-auth/') || url.startsWith('/night-auth?')) {
    return next();
  }
  const method = String(req.method ?? 'GET').toUpperCase();
  if (!shouldGate(url, req.headers ?? {}, req.rawHeaders)) return next();
  void coverDocument().then(html => {
    if (html === null) {
      res.statusCode = 503;
      res.setHeader('retry-after', '5');
      res.setHeader('content-type', 'text/plain; charset=utf-8');
      res.setHeader('cache-control', 'no-store');
      res.end(method === 'HEAD' ? undefined : 'Service temporarily unavailable');
      return;
    }
    if (!hasGateCookie(req.headers ?? {})) {
      res.setHeader('set-cookie', gateCookieHeader(req.headers ?? {}));
    }
    res.statusCode = 200;
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    res.end(method === 'HEAD' ? undefined : html);
  });
});

const serverDir = path.join(__dirname, 'dist/server');
const entryPath = path.join(serverDir, 'entry.mjs');
const entryUrl = pathToFileURL(entryPath).href;
const { handler } = await import(entryUrl);

app.use((_req: any, res: any, next: any) => {
  if (!res.getHeader('cache-control')) res.setHeader('cache-control', 'no-store');
  next();
});

app.use(handler);

const shutdown = (signal: NodeJS.Signals) => {
  console.log(chalk.gray(`[server] ${signal}, shutting down`));
  try {
    void wisp.stop();
  } catch {}
  void app.close().finally(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
};
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

app.listen({ host: '0.0.0.0', port }, err => {
  if (err) {
    console.error(chalk.red('Error starting server:'), err);
    try {
      void wisp.stop();
    } catch {}
    process.exit(1);
  }

  const deploymentURL = findProvider(port);

  console.log('');
  console.log(' ┌────────────────────────────┐ ');
  console.log(' │  ' + chalk.bold('Lunar v' + version) + '           │ ');
  console.log(' ├────────────────────────────┤ ');
  if (deploymentURL) {
    console.log(
      ' │ ' + chalk.cyan('Cloud Deployment') + '    ' + chalk.green(deploymentURL) + ' │ ',
    );
  } else {
    console.log(' │ ' + chalk.cyan('Local') + '   ' + chalk.green('localhost:' + port) + '   │ ');
    console.log(' │ ' + chalk.cyan('Network') + ' ' + chalk.green('127.0.0.1:' + port) + ' │ ');
  }
  console.log(' └────────────────────────────┘ ');
  console.log('');
});
