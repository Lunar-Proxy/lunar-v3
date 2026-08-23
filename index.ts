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
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { version } from './package.json' with { type: 'json' };
import { findProvider } from './server/index/cloud';
import { Mrrowisp } from 'mrrowisp/dist/index.js';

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

wisp.start();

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

const app = Fastify({
  serverFactory: handler => {
    const server = createServer();
    const requestHandler = (req: any, res: any) => handler(req, res);
    const upgradeHandler = (req: any, socket: any, head: any) => {
      if (req.url?.endsWith('/v1/socket/')) {
        wisp.route(req, socket, head);
      } else {
        socket.destroy();
      }
    };

    server.on('request', requestHandler);
    server.on('upgrade', upgradeHandler);

    return server;
  },
});

await app.register(fastifyCompress, {
  global: true,
  threshold: 1024,
  encodings: ['br', 'gzip', 'deflate'],
});

await app.register(fastifyHelmet, {
  crossOriginEmbedderPolicy: { policy: 'require-corp' },
  crossOriginOpenerPolicy: { policy: 'same-origin' },
  contentSecurityPolicy: false,
  xPoweredBy: false,
});

app.addHook('onRequest', (_req, reply, done) => {
  (_req.raw as any)._reply = reply;
  done();
});

await app.register(fastifyMiddie);

const staticFileOptions: FastifyStaticOptions = {
  decorateReply: true,
  setHeaders(reply: FastifyReply, filePath: string) {
    const normalized = filePath.replace(/\\/g, '/');
    if (/\.(html?|astro)$/i.test(filePath)) {
      reply.header('Cache-Control', 'no-cache, no-store, must-revalidate');
    } else if (/\/(v1\/engine\/|sw\.js$)/.test(normalized)) {
      reply.header('Cache-Control', 'no-cache');
    } else {
      const hashed = /(?:[/]|[.\-_])[a-z0-9_-]{8,}\.(js|css|woff2?|png|jpe?g|svg|webp|gif)$/i.test(
        filePath,
      );
      reply.header(
        'Cache-Control',
        hashed ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
      );
    }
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

app.use((req: any, res: any, next: any) => {
  const reply = req._reply;
  if (!reply) {
    next();
    return;
  }

  const chunks: Buffer[] = [];
  let headWritten = false;
  let statusCode = 200;
  let responseHeaders: Record<string, string> = {};
  const origWriteHead = res.writeHead.bind(res);
  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);

  res.writeHead = (status: number, statusText?: any, hdrs?: any) => {
    headWritten = true;
    statusCode = status;
    if (typeof statusText === 'object' && statusText !== null) {
      responseHeaders = { ...statusText };
    } else if (hdrs) {
      responseHeaders = { ...hdrs };
    }
    return res;
  };

  res.write = (chunk: any) => {
    if (chunk) chunks.push(Buffer.from(chunk));
    return true;
  };

  res.end = (chunk?: any) => {
    if (chunk) chunks.push(Buffer.from(chunk));
    res.writeHead = origWriteHead;
    res.write = origWrite;
    res.end = origEnd;
    const body = Buffer.concat(chunks);
    const contentType = (responseHeaders['content-type'] ||
      responseHeaders['Content-Type'] ||
      '') as string;

    if (!headWritten) statusCode = res.statusCode;

    if (statusCode === 204 || statusCode === 304 || req.method === 'HEAD') {
      origWriteHead(statusCode, responseHeaders);
      origEnd();
      return;
    }

    if (!contentType.startsWith('text/html')) {
      origWriteHead(statusCode, responseHeaders);
      origWrite(body);
      origEnd();
      return;
    }

    const acceptEncoding = (req.headers['accept-encoding'] || '') as string;

    if (body.length > 1024 && /\bgzip\b/.test(acceptEncoding)) {
      zlib.gzip(body, (_err, compressed) => {
        if (_err) {
          reply.status(statusCode).headers(responseHeaders).send(body);
        } else {
          reply
            .header('Content-Encoding', 'gzip')
            .header('Content-Length', compressed.length.toString())
            .header('Vary', 'Accept-Encoding')
            .status(statusCode)
            .headers(responseHeaders)
            .send(compressed);
        }
      });
    } else if (body.length > 1024 && /\bdeflate\b/.test(acceptEncoding)) {
      zlib.deflate(body, (_err, compressed) => {
        if (_err) {
          reply.status(statusCode).headers(responseHeaders).send(body);
        } else {
          reply
            .header('Content-Encoding', 'deflate')
            .header('Content-Length', compressed.length.toString())
            .header('Vary', 'Accept-Encoding')
            .status(statusCode)
            .headers(responseHeaders)
            .send(compressed);
        }
      });
    } else {
      reply.status(statusCode).headers(responseHeaders).send(body);
    }
  };

  next();
});

app.use(handler);

app.setNotFoundHandler((req, reply) => {
  console.error('[404]', req.url);
  const notFoundText = fs.existsSync('404') ? fs.readFileSync('404', 'utf8') : '404 Not Found';
  reply.type('text/plain').send(notFoundText);
});

app.setErrorHandler((err, req, reply) => {
  console.error('[err]', req.url, err);
  reply.status(500).send({ statusCode: 500, error: 'Internal Server Error', message: err.message });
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
