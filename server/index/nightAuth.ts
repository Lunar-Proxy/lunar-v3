import type { FastifyReply, FastifyRequest } from 'fastify';

const PREFIX = '/night-auth';
const AUTH_URL = 'https://jwtauth-srv-api.night-x.com';
const EXTRA_ROUTES = new Set(['/login/mfa']);
const EXTRA_PREFIXES = ['/passkey/'];
const FORWARD_HEADERS = ['accept', 'content-type', 'authorization', 'x-refresh-token'];
const RESPONSE_HEADERS = ['content-type', 'retry-after', 'cache-control'];
const SAFE_METHODS = new Set(['GET', 'HEAD']);
const MAX_BODY = 8 * 1024 * 1024;
const TIMEOUT = 10_000;
const SEGMENT = /^[A-Za-z0-9_-]+$/;

export interface NightAuthResult {
  status: number;
  headers: Headers;
  body: ArrayBuffer;
}

function errorResult(
  status: number,
  code: string,
  message: string,
  retryAfter?: number,
): NightAuthResult {
  const headers = new Headers({ 'content-type': 'application/json', 'cache-control': 'no-store' });
  if (retryAfter !== undefined) headers.set('retry-after', String(retryAfter));
  return {
    status,
    headers,
    body: new TextEncoder().encode(JSON.stringify({ error: message, code })).buffer,
  };
}

function normalizeAuthPath(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}

export function isExtraNightAuthRoute(path: string): boolean {
  if (EXTRA_ROUTES.has(path)) return true;
  return EXTRA_PREFIXES.some(prefix => {
    if (!path.startsWith(prefix)) return false;
    return path
      .slice(prefix.length)
      .split('/')
      .every(segment => SEGMENT.test(segment));
  });
}

export async function forwardNightAuth(input: {
  path: string;
  search?: string;
  method: string;
  headers: Headers;
  body?: ArrayBuffer | null;
}): Promise<NightAuthResult | null> {
  const path = normalizeAuthPath(input.path);
  if (!isExtraNightAuthRoute(path)) return null;
  const method = input.method.toUpperCase();
  const write = !SAFE_METHODS.has(method);
  const site = input.headers.get('sec-fetch-site');
  if (write && site !== null && site !== 'same-origin') {
    return errorResult(403, 'cross_site', 'That request came from another site');
  }
  if (write) {
    const type = input.headers.get('content-type');
    if (!type || type.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return errorResult(415, 'not_json', 'Send that request as JSON');
    }
  }
  const body = input.body ?? null;
  if (body && body.byteLength > MAX_BODY) {
    return errorResult(413, 'too_large', 'That request is too big');
  }

  const headers = new Headers();
  for (const name of FORWARD_HEADERS) {
    const value = input.headers.get(name);
    if (value) headers.set(name, value);
  }
  const cookie = input.headers.get('cookie');
  if (cookie) {
    const refresh = cookie
      .split(';')
      .map(part => part.trim())
      .filter(part => part.startsWith('refresh_token='));
    if (refresh.length) headers.set('cookie', refresh.join('; '));
  }

  let response: Response;
  try {
    response = await fetch(`${AUTH_URL}${path}${input.search ?? ''}`, {
      method,
      headers,
      body: write ? body : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT),
    });
  } catch {
    return errorResult(
      502,
      'night_unavailable',
      "Night can't be reached right now. Try again soon.",
    );
  }

  let responseBody: ArrayBuffer;
  try {
    responseBody = await response.arrayBuffer();
  } catch {
    return errorResult(
      502,
      'night_unavailable',
      "Night can't be reached right now. Try again soon.",
    );
  }
  const responseHeaders = new Headers();
  for (const name of RESPONSE_HEADERS) {
    const value = response.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  for (const value of response.headers.getSetCookie()) {
    responseHeaders.append('set-cookie', value);
  }
  return {
    status: response.status,
    headers: responseHeaders,
    body: responseBody,
  };
}

const TOO_LARGE = Symbol('too-large');

async function readLimitedBody(
  request: Request,
  limit: number,
): Promise<ArrayBuffer | null | typeof TOO_LARGE> {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel().catch(() => {});
        return TOO_LARGE;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body.buffer;
}

function toResponse(result: NightAuthResult): Response {
  return new Response(result.body.byteLength ? result.body : null, {
    status: result.status,
    headers: result.headers,
  });
}

export async function handleExtraNightAuth(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(PREFIX)) return null;
  const path = normalizeAuthPath(url.pathname.slice(PREFIX.length) || '/');
  if (!isExtraNightAuthRoute(path)) return null;
  const write = !SAFE_METHODS.has(request.method.toUpperCase());
  let body: ArrayBuffer | null = null;
  if (write) {
    const declared = Number(request.headers.get('content-length') ?? '');
    if (Number.isFinite(declared) && declared > MAX_BODY) {
      return toResponse(errorResult(413, 'too_large', 'That request is too big'));
    }
    const read = await readLimitedBody(request, MAX_BODY);
    if (read === TOO_LARGE) {
      return toResponse(errorResult(413, 'too_large', 'That request is too big'));
    }
    body = read;
  }
  const result = await forwardNightAuth({
    path,
    search: url.search,
    method: request.method,
    headers: request.headers,
    body,
  });
  return result ? toResponse(result) : null;
}

export function extraNightAuthFastify() {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> => {
    const url = new URL(request.url, 'http://localhost');
    const path = normalizeAuthPath(url.pathname.slice(PREFIX.length) || '/');
    const write = !SAFE_METHODS.has(request.method.toUpperCase());
    const headers = new Headers();
    for (const [name, value] of Object.entries(request.headers)) {
      if (typeof value === 'string') headers.set(name, value);
      else if (Array.isArray(value)) headers.set(name, value.join(', '));
    }
    const result = await forwardNightAuth({
      path,
      search: url.search,
      method: request.method,
      headers,
      body: write ? toBody(request.body) : null,
    });
    if (!result) return reply.code(404).send({ error: 'Not found', code: 'not_found' });
    reply.code(result.status);
    for (const [name, value] of result.headers) {
      if (name !== 'set-cookie') reply.header(name, value);
    }
    const cookies = result.headers.getSetCookie();
    if (cookies.length) reply.header('set-cookie', cookies);
    return reply.send(result.body.byteLength ? Buffer.from(result.body) : undefined);
  };
}

function toBody(body: unknown): ArrayBuffer | null {
  if (body == null) return null;
  if (Buffer.isBuffer(body)) {
    return body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer;
  }
  try {
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    return text === undefined ? null : new TextEncoder().encode(text).buffer;
  } catch {
    return null;
  }
}
