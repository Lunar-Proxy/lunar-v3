import type { APIRoute } from 'astro';

export const GET: APIRoute = async ({ request }) => {
  try {
    const url = new URL(request.url);
    const artist = url.searchParams.get('artist');
    const title = url.searchParams.get('title');
    if (!artist || !title) return new Response('Missing artist or title', { status: 400 });

    const res = await fetch(
      `https://lrclib.net/api/get?artist_name=${encodeURIComponent(artist)}&track_name=${encodeURIComponent(title)}`
    );
    if (!res.ok) return new Response('Not found', { status: 404 });

    const data = await res.json();
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=86400',
      },
    });
  } catch {
    return new Response('Proxy error', { status: 500 });
  }
};
