import type { APIRoute } from 'astro';
import { chiiSessionCookie } from '../../../../server/plugins/chii';

export const GET: APIRoute = ({ request }) =>
  new Response(null, {
    status: 204,
    headers: {
      'Cache-Control': 'no-store',
      'Set-Cookie': chiiSessionCookie(request),
    },
  });
