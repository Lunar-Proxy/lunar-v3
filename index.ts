import fastifyCompress from '@fastify/compress';
import fastifyHelmet from '@fastify/helmet';
import fastifyMiddie from '@fastify/middie';
import fastifyStatic from '@fastify/static';
import type { FastifyStaticOptions } from '@fastify/static';
import type { FastifyReply } from 'fastify';
import chalk from 'chalk';
import Fastify from 'fastify';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { version } from './package.json' with { type: 'json' };
import { findProvider } from './server/index/cloud';
import { Mrrowisp } from 'mrrowisp';
import { randomBytes, randomInt } from 'node:crypto';
import { getBuildConfig, loadBuildManifest } from './server/plugins/buildConfig';
import { createFramedWispRouter } from './server/plugins/framedWisp';
import { createChiiUpgradeRouter } from './server/plugins/chii';
import { routeUpgrade } from './src/utils/upgrade-router';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 8080;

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
  trustedProxies: ['127.0.0.1', '::1'],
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
  const distExists = fs.existsSync('dist');

  if (!distExists) {
    console.log(chalk.yellow('Building...'));
    try {
      execSync('npm run build', { stdio: 'inherit' });
      console.log(chalk.green('Done'));
    } catch (error) {
      console.error(chalk.red('Build failed:'), error);
      process.exit(1);
    }
  } else {
    console.log(chalk.gray('Using existing build'));
  }
}

await ensureBuild();

const startupManifest = loadBuildManifest();
const frameConfig = startupManifest?.frame ?? getBuildConfig().network.frame;
const routeFramedWisp = createFramedWispRouter(() => (wisp as any).processPorts?.[0], frameConfig);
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
    const builds = paths.map(path => ({
      network: { path },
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

const opaque = (bytes: number, encoding: BufferEncoding = 'base64url'): string =>
  randomBytes(bytes).toString(encoding).replace(/=+$/, '');
const pickOf = <T>(list: readonly T[]): T => list[randomInt(list.length)];
const CF_POPS = [
  'ATL',
  'BOS',
  'CDG',
  'DFW',
  'EWR',
  'FRA',
  'IAD',
  'JFK',
  'LAX',
  'LHR',
  'MIA',
  'NRT',
  'ORD',
  'SEA',
  'SIN',
  'SYD',
  'YYZ',
] as const;
const AWS_POPS = ['IAD79-P1', 'LAX50-C1', 'FRA56-P2', 'LHR62-C3', 'SIN2-C1', 'ORD58-P4'] as const;
const coverHeaders = (): Record<string, string> | null => {
  const provider = startupManifest?.provider;
  switch (provider) {
    case 'cloudflare':
      return {
        server: 'cloudflare',
        'cf-ray': `${opaque(8, 'hex')}-${pickOf(CF_POPS)}`,
        'cf-cache-status': pickOf(['HIT', 'MISS', 'DYNAMIC'] as const),
        'alt-svc': 'h3=":443"; ma=86400',
      };
    case 'aws':
      return {
        server: 'AmazonS3',
        via: `1.1 ${opaque(16, 'hex')}.cloudfront.net (CloudFront)`,
        'x-amz-cf-pop': pickOf(AWS_POPS),
        'x-cache': pickOf(['Hit from cloudfront', 'Miss from cloudfront'] as const),
        'x-amz-server-side-encryption': 'AES256',
      };
    case 'azure':
      return {
        server: 'Microsoft-IIS/10.0',
        'x-azure-ref': opaque(48),
        'x-cache': pickOf(['TCP_HIT', 'TCP_MISS'] as const),
        'x-content-type-options': 'nosniff',
      };
    case 'firebase':
      return {
        'x-served-by': `cache-${pickOf(CF_POPS).toLowerCase()}${opaque(2, 'hex')}`,
        'x-cache': pickOf(['HIT', 'MISS'] as const),
        'alt-svc': 'h3=":443"; ma=2592000',
      };
    case 'gcp':
      return {
        server: 'Google Frontend',
        via: '1.1 google',
        'alt-svc': 'h3=":443"; ma=2592000',
        'x-content-type-options': 'nosniff',
      };
    default:
      return null;
  }
};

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

app.use((_req: any, res: any, next: any) => {
  const headers = coverHeaders();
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
    const basename = path.basename(filePath);
    const serviceWorker =
      basename === 'sw.js' ||
      basename === 'service-worker.js' ||
      basename === 'firebase-messaging-sw.js';
    if (/\.(?:html?|astro)$/i.test(filePath) || serviceWorker) {
      reply.header('Cache-Control', 'no-cache, no-store, must-revalidate');
    } else {
      const hashed = /(?:[/]|[.\-_])[a-z0-9_-]{8,}\.(js|css|woff2?|png|jpe?g|svg|webp|gif)$/i.test(
        filePath,
      );
      reply.header(
        'Cache-Control',
        hashed ? 'public, max-age=31536000, immutable' : 'no-cache, no-store, must-revalidate',
      );
    }
    if (filePath.endsWith('.sty')) reply.type('text/css; charset=utf-8');
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'SAMEORIGIN');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  },
  root: path.join(__dirname, 'dist/client'),
  wildcard: false,
};

await app.register(fastifyStatic, staticFileOptions);

const serverDir = path.join(__dirname, 'dist/server');
const entryPath = path.join(serverDir, 'entry.mjs');
const entryUrl = pathToFileURL(entryPath).href;
const { handler } = await import(entryUrl);

app.use(handler);

app.setErrorHandler((err, req, reply) => {
  console.error('[err]', req.url, err);
  reply.status(500).send({
    statusCode: 500,
    error: 'Internal Server Error',
    message: err instanceof Error ? err.message : String(err),
  });
});

app.listen({ host: '0.0.0.0', port }, err => {
  if (err) {
    console.error(chalk.red('Error starting server:'), err);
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
