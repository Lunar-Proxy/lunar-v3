import type { APIRoute } from 'astro';

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_REDIRECTS = 4;
const IMAGE_TYPE = /^image\/(?:avif|bmp|gif|jpeg|png|webp|x-icon)$/i;
const IMAGE_HOSTS = [
  'raw.githubusercontent.com',
  'truffled.lol',
  'velara.cc',
  'img.gamedistribution.com',
  'selenite.cc',
  'cdn3.bluestacks.com',
  'cdn-icon.bluestacks.com',
];
const FALLBACK_IMAGE =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="10" fill="#26233a"/><path d="M25 65l16-18 11 12 8-8 12 14H25z" fill="none" stroke="#6e6a86" stroke-width="4" stroke-linejoin="round"/><circle cx="38" cy="35" r="5" fill="#6e6a86"/></svg>';

function fallbackImage(): Response {
  return new Response(FALLBACK_IMAGE, {
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Lunar-Image-Fallback': 'true',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function allowedImageUrl(value: string | URL): URL | null {
  try {
    const url = value instanceof URL ? new URL(value) : new URL(value);
    const host = url.hostname.toLowerCase();
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      (url.port && url.port !== '443') ||
      !IMAGE_HOSTS.some(domain => host === domain || host.endsWith(`.${domain}`))
    ) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

async function readBounded(response: Response): Promise<Uint8Array | null> {
  const length = Number(response.headers.get('content-length'));
  if (Number.isFinite(length) && length > MAX_IMAGE_BYTES) {
    await response.body?.cancel();
    return null;
  }
  if (!response.body) return null;

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_IMAGE_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const image = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    image.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return image;
}

export const POST: APIRoute = async ({ request }) => {
  if (Number(request.headers.get('content-length')) > 8192) {
    return new Response('Request too large', { status: 413 });
  }
  let requested = '';
  try {
    const body = await request.json();
    requested = typeof body?.url === 'string' ? body.url : '';
  } catch {}
  if (!requested) return new Response('Missing url', { status: 400 });
  if (requested.length > 4096) return new Response('URL too long', { status: 413 });

  let target = allowedImageUrl(requested);
  if (!target) return new Response('Unsupported image host', { status: 403 });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    let response: Response | null = null;
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
      response = await fetch(target, { redirect: 'manual', signal: controller.signal });
      if (![301, 302, 303, 307, 308].includes(response.status)) break;
      const location = response.headers.get('location');
      if (!location || redirects === MAX_REDIRECTS) {
        return fallbackImage();
      }
      const next = allowedImageUrl(new URL(location, target));
      if (!next) return new Response('Unsupported redirect host', { status: 403 });
      target = next;
    }

    if (!response?.ok) return fallbackImage();
    const contentType = response.headers.get('content-type')?.split(';', 1)[0].trim() || '';
    if (!IMAGE_TYPE.test(contentType))
      return new Response('Unsupported image type', { status: 415 });
    const image = await readBounded(response);
    if (!image) return new Response('Image is too large or empty', { status: 413 });

    return new Response(image.buffer as ArrayBuffer, {
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(image.byteLength),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return fallbackImage();
  } finally {
    clearTimeout(timeout);
  }
};
