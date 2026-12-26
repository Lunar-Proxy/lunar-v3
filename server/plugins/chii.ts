import { createRequire } from 'node:module';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// no you cannot see everyone elses chii devtools, no sharing is for losers
const require = createRequire(import.meta.url);
const ChiiWebSocketServer = require('chii/server/lib/WebSocketServer') as new () => any;
type ChiiSession = { server: any; cleanup?: NodeJS.Timeout };
const SESSION_COOKIE = 'ci_ses';
const MAX_SESSIONS = 64;
const MAX_FIELD_LENGTH = 2048;
const MAX_SOCKETS_PER_SESSION = 32;
const MAX_SOCKETS_TOTAL = 256;
const MAX_PAYLOAD = 1024 * 1024;
const sessions = new Map<string, ChiiSession>();
let activeSockets = 0;

const secretHost = globalThis as { __chiiCookieSecret?: Buffer };
const cookieSecret = (secretHost.__chiiCookieSecret ??= randomBytes(32));

function sign(id: string): string {
  return createHmac('sha256', cookieSecret).update(id).digest('base64url').slice(0, 22);
}

function verify(value: string): string | null {
  const [id, signature, ...rest] = value.split('.');
  if (rest.length || !id || !signature) return null;
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(id)) return null;
  const expected = Buffer.from(sign(id));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  return id;
}

function field(value: string | null): string {
  return (value ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, '').slice(0, MAX_FIELD_LENGTH);
}

function evictOldestSession(): void {
  const oldest = sessions.entries().next();
  if (oldest.done) return;
  const [id, session] = oldest.value;
  clearTimeout(session.cleanup);
  sessions.delete(id);
  try {
    for (const ws of session.server._wss.clients ?? []) {
      try {
        ws.terminate();
      } catch {}
    }
    session.server._wss.close();
  } catch {}
}

function sessionId(request: any): string | null {
  const cookies = String(request.headers?.cookie || '');
  const value = cookies
    .split(';')
    .map((part: string) => part.trim())
    .find((part: string) => part.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);
  return value ? verify(value) : null;
}

export function chiiSessionCookie(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-proto')?.toLowerCase();
  const secure =
    forwarded === 'https' || new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  const existing = request.headers
    .get('cookie')
    ?.split(';')
    .map(part => part.trim())
    .find(part => part.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);
  const existingId = existing ? verify(existing) : null;
  const id = existingId ?? randomBytes(24).toString('hex');
  return `${SESSION_COOKIE}=${id}.${sign(id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${secure}`;
}

export function createChiiUpgradeRouter(prefix: string) {
  const base = prefix.endsWith('/') ? prefix : `${prefix}/`;

  return (request: any, socket: any, head: any): boolean => {
    let parsed: URL;
    try {
      parsed = new URL(request.url || '/', 'http://localhost');
    } catch {
      return false;
    }
    if (!parsed.pathname.startsWith(base)) return false;
    const [type, channelId, ...extra] = parsed.pathname.slice(base.length).split('/');
    if (
      extra.length ||
      !['target', 'client'].includes(type) ||
      !/^[A-Za-z0-9_-]+$/.test(channelId || '')
    ) {
      return false;
    }

    const origin = request.headers.origin;
    if (origin) {
      if (origin === 'null') {
        socket.destroy();
        return true;
      }
      try {
        if (new URL(origin).host !== request.headers.host) {
          socket.destroy();
          return true;
        }
      } catch {
        socket.destroy();
        return true;
      }
    }

    const id = sessionId(request);
    if (!id) {
      socket.destroy();
      return true;
    }
    let session = sessions.get(id);
    if (session) {
      sessions.delete(id);
      sessions.set(id, session);
    } else {
      if (sessions.size >= MAX_SESSIONS) evictOldestSession();
      const nextServer = new ChiiWebSocketServer();
      try {
        if (nextServer._wss?.options) nextServer._wss.options.maxPayload = MAX_PAYLOAD;
        nextServer._wss?.on?.('error', () => {});
      } catch {}
      session = { server: nextServer };
      sessions.set(id, session);
    }
    const { server } = session;
    clearTimeout(session.cleanup);
    session.cleanup = undefined;

    if (
      activeSockets >= MAX_SOCKETS_TOTAL ||
      (server._wss?.clients?.size ?? 0) >= MAX_SOCKETS_PER_SESSION
    ) {
      socket.destroy();
      return true;
    }

    try {
      server._wss.handleUpgrade(request, socket, head, (ws: any) => {
        activeSockets++;
        ws.on('error', () => {
          try {
            ws.terminate();
          } catch {}
        });
        try {
          ws.type = type;
          ws.id = channelId;
          const query = parsed.searchParams;
          if (type === 'target') {
            ws.chiiUrl = field(query.get('url'));
            ws.title = field(query.get('title'));
            ws.favicon = field(query.get('favicon'));
            ws.rtc = query.get('rtc') === 'true';
          } else {
            ws.target = field(query.get('target'));
          }
          ws.once('close', () => {
            activeSockets = Math.max(0, activeSockets - 1);
            if (sessions.get(id) !== session) return;
            if (session!.cleanup) clearTimeout(session!.cleanup);
            session!.cleanup = setTimeout(() => {
              if (server._wss.clients.size || sessions.get(id) !== session) return;
              server._wss.close();
              sessions.delete(id);
            }, 30_000);
            session!.cleanup.unref();
          });
          server._wss.emit('connection', ws, request);
        } catch {
          try {
            ws.close(1011, 'Chii connection failed');
          } catch {}
        }
      });
    } catch {
      socket.destroy();
    }
    return true;
  };
}
