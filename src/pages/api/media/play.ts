import type { APIRoute } from 'astro';
import { getDeezerClient } from './_client.js';
import { decryptTrack } from '../../../server/music/deezer/blowfish.js';

export const GET: APIRoute = async ({ request }) => {
  try {
    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (!id)
      return new Response(JSON.stringify({ error: 'Missing id' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });

    const dc = await getDeezerClient();
    const data = await dc.getTrackData(Number(id));
    const trackToken = data?.TRACK_TOKEN;
    if (!trackToken)
      return new Response(JSON.stringify({ error: 'No track token' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });

    const finalStreamUrl = await dc.getStreamUrl(trackToken);
    if (!finalStreamUrl)
      return new Response(JSON.stringify({ error: 'No stream URL' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });

    const audioRes = await fetch(finalStreamUrl);
    if (!audioRes.ok || !audioRes.body)
      return new Response(JSON.stringify({ error: 'Failed to fetch audio' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      });

    const encrypted = Buffer.from(await audioRes.arrayBuffer());

    const isId3 = encrypted[0] === 0x49 && encrypted[1] === 0x44 && encrypted[2] === 0x33;
    const isMp3Sync = encrypted[0] === 0xff && (encrypted[1] & 0xe0) === 0xe0;

    const output = isId3 || isMp3Sync ? encrypted : decryptTrack(Number(id), encrypted);

    return new Response(new Uint8Array(output), {
      status: 200,
      headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(output.length) },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
