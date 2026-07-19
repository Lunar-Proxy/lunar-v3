import type { APIRoute } from 'astro';

const json = (suggestions: string[]) =>
  new Response(JSON.stringify({ suggestions }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });

export const POST: APIRoute = async ({ request }) => {
  let q = '';

  try {
    const body = await request.json();
    q = String(body?.q || '').trim();
  } catch {
    q = '';
  }

  if (!q) return json([]);

  try {
    const upstream = await fetch(`https://duckduckgo.com/ac/?q=${encodeURIComponent(q)}&type=list`);

    if (!upstream.ok) return json([]);

    const data = await upstream.json();

    let suggestions: string[] = [];
    if (Array.isArray(data)) {
      if (data.length >= 2 && typeof data[0] === 'string' && Array.isArray(data[1])) {
        suggestions = data[1]
          .filter((item: unknown) => typeof item === 'string')
          .slice(0, 6) as string[];
      } else {
        suggestions = data
          .map((item: any) => (typeof item?.phrase === 'string' ? item.phrase : null))
          .filter(Boolean)
          .slice(0, 6);
      }
    }

    return json(suggestions);
  } catch {
    return json([]);
  }
};
