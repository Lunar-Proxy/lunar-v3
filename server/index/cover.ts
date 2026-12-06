import { randomBytes, randomInt } from 'node:crypto';

const opaque = (bytes: number, encoding: BufferEncoding = 'base64url'): string =>
  randomBytes(bytes).toString(encoding).replace(/=+$/, '');
const pickOf = <T>(list: readonly T[]): T => list[randomInt(list.length)];
const hex = (bytes: number): string => opaque(bytes, 'hex');

const EDGE_POPS = [
  'ATL',
  'BOS',
  'CDG',
  'DFW',
  'EWR',
  'FRA',
  'IAD',
  'JFK',
  'LAX',
  'LHR',
  'MIA',
  'NRT',
  'ORD',
  'SEA',
  'SIN',
  'SYD',
  'YYZ',
] as const;
const AWS_POPS = ['IAD79-P1', 'LAX50-C1', 'FRA56-P2', 'LHR62-C3', 'SIN2-C1', 'ORD58-P4'] as const;
const VERCEL_REGIONS = ['iad1', 'sfo1', 'fra1', 'sin1', 'lhr1', 'syd1'] as const;
const FLY_REGIONS = ['iad', 'sfo', 'fra', 'sin', 'lhr', 'syd'] as const;
const DENO_REGIONS = ['iad', 'sfo', 'fra', 'sin', 'syd'] as const;

export function coverHeaders(provider: string | undefined): Record<string, string> | null {
  switch (provider) {
    case 'cloudflare':
      return {
        server: 'cloudflare',
        'cf-ray': `${hex(8)}-${pickOf(EDGE_POPS)}`,
        'cf-cache-status': pickOf(['HIT', 'MISS', 'DYNAMIC', 'EXPIRED', 'REVALIDATED'] as const),
        'alt-svc': 'h3=":443"; ma=86400',
      };
    case 'aws':
      return {
        server: 'AmazonS3',
        via: `1.1 ${hex(16)}.cloudfront.net (CloudFront)`,
        'x-amz-cf-id': `${opaque(30)}==`,
        'x-amz-cf-pop': pickOf(AWS_POPS),
        'x-cache': pickOf([
          'Hit from cloudfront',
          'Miss from cloudfront',
          'RefreshHit from cloudfront',
        ] as const),
        'x-amz-server-side-encryption': 'AES256',
      };
    case 'azure':
      return {
        server: 'Microsoft-IIS/10.0',
        'x-azure-ref': `0${hex(47)}Z`,
        'x-cache': pickOf(['TCP_HIT', 'TCP_MISS', 'TCP_REFRESH_HIT'] as const),
        'x-content-type-options': 'nosniff',
      };
    case 'firebase':
      return {
        'x-served-by': `cache-${pickOf(EDGE_POPS).toLowerCase()}${hex(2)}`,
        'x-cache': pickOf(['HIT', 'MISS'] as const),
        'x-cache-hits': pickOf(['0', '1', '2'] as const),
        'x-timer': `S${Math.floor(Date.now() / 1000)}.${randomInt(100_000, 999_999)},VS0,VE${randomInt(1, 9)}`,
        'alt-svc': 'h3=":443"; ma=2592000',
      };
    case 'gcp':
      return {
        server: 'Google Frontend',
        via: '1.1 google',
        'alt-svc': 'h3=":443"; ma=2592000',
        'x-content-type-options': 'nosniff',
        'x-cloud-trace-context': `${hex(16)}/${hex(8)};o=${pickOf(['0', '1'] as const)}`,
      };
    case 'vercel':
      return {
        server: 'Vercel',
        'x-vercel-id': `${pickOf(VERCEL_REGIONS)}::${hex(6)}-${hex(10)}`,
        'x-vercel-cache': pickOf(['HIT', 'MISS', 'STALE', 'BYPASS'] as const),
      };
    case 'netlify':
      return {
        server: 'Netlify',
        'x-nf-request-id': `01${hex(12).toUpperCase()}`,
        'x-nf-render-mode': 'odbb',
        'cache-status': '"Netlify Edge"; hit',
      };
    case 'deno':
      return {
        server: 'deno',
        'x-deno-ray': `${hex(8)}-${pickOf(DENO_REGIONS)}`,
        'x-deno-execution-id': hex(16),
      };
    case 'fly':
      return {
        server: 'Fly',
        'fly-request-id': `01${hex(11).toUpperCase()}-${pickOf(FLY_REGIONS)}`,
        'fly-cache-status': pickOf(['HIT', 'MISS'] as const),
        'fly-region': pickOf(FLY_REGIONS),
      };
    case 'render':
      return {
        server: 'Render',
        'x-render-origin-server': 'Render',
        'x-request-id': hex(16),
      };
    default:
      return null;
  }
}
