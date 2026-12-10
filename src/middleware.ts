import { defineMiddleware } from 'astro:middleware';
import { createAuthRelay } from '@nightnetwork/night-plus/server';
import { handleExtraNightAuth } from '../server/index/nightAuth';

const relay = createAuthRelay({ prefix: '/night-auth' });

export const onRequest = defineMiddleware(async (context, next) => {
  if (context.url.pathname.startsWith('/night-auth')) {
    const extra = await handleExtraNightAuth(context.request);
    if (extra) return extra;
    const relayed = await relay.handle(context.request);
    if (relayed) return relayed;
  }
  return next();
});
