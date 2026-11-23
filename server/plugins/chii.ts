import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';

// no you cannot see everyone elses chii devtools, no sharing is for losers
const require = createRequire(import.meta.url);
const ChiiWebSocketServer = require('chii/server/lib/WebSocketServer') as new () => any;
type ChiiSession = { server: any; cleanup?: NodeJS.Timeout };
const sessions = new Map<string, ChiiSession>();
const SESSION_COOKIE = 'ci_ses';

function sessionId(request: any): string | null {
  const cookies = String(request.headers?.cookie || '');
  const value = cookies
    .split(';')
    .map((part: string) => part.trim())
    .find((part: string) => part.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);
  return value && /^[A-Za-z0-9_-]{32,64}$/.test(value) ? value : null;
}

export function chiiSessionCookie(request: Request): string {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  const existing = request.headers
    .get('cookie')
    ?.split(';')
    .map(part => part.trim())
    .find(part => part.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);
  const id =
    existing && /^[A-Za-z0-9_-]{32,64}$/.test(existing)
      ? existing
      : randomBytes(24).toString('hex');
  return `${SESSION_COOKIE}=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${secure}`;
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

    const id = sessionId(request);
    if (!id) {
      socket.destroy();
      return true;
    }
    let session = sessions.get(id);
    if (!session) {
      session = { server: new ChiiWebSocketServer() };
      sessions.set(id, session);
    }
    const { server } = session;
    clearTimeout(session.cleanup);
    session.cleanup = undefined;

    server._wss.handleUpgrade(request, socket, head, (ws: any) => {
      ws.type = type;
      ws.id = channelId;
      const query = parsed.searchParams;
      if (type === 'target') {
        ws.chiiUrl = query.get('url');
        ws.title = query.get('title');
        ws.favicon = query.get('favicon');
        ws.rtc = query.get('rtc') === 'true';
      } else {
        ws.target = query.get('target');
      }
      ws.once('close', () => {
        if (sessions.get(id) !== session) return;
        session!.cleanup = setTimeout(() => {
          if (server._wss.clients.size || sessions.get(id) !== session) return;
          server._wss.close();
          sessions.delete(id);
        }, 30_000);
        session!.cleanup.unref();
      });
      server._wss.emit('connection', ws, request);
    });
    return true;
  };
}
