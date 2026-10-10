import type { APIRoute } from 'astro';

export const GET: APIRoute = async ({ request }) => {
  try {
    const url = new URL(request.url);
    const target = url.searchParams.get('url');
    if (!target) return new Response('Missing url', { status: 400 });

    const res = await fetch(target);
    if (!res.ok) return new Response('Not found', { status: 404 });

    const contentType = res.headers.get('content-type') || 'image/jpeg';
    const buf = await res.arrayBuffer();

    return new Response(buf, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400',
      },
    });
  } catch {
    return new Response('Proxy error', { status: 500 });
  }
};
