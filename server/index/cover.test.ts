import assert from 'node:assert/strict';
import test from 'node:test';
import { coverHeaders } from './cover';
import { coverProviders } from '../plugins/buildConfig';

const PROTECTED_HEADERS = new Set([
  'content-length',
  'content-encoding',
  'content-type',
  'transfer-encoding',
  'connection',
  'location',
  'set-cookie',
  'cache-control',
  'vary',
]);

test('returns no cover for unknown or missing providers', () => {
  assert.equal(coverHeaders(undefined), null);
  assert.equal(coverHeaders(''), null);
  assert.equal(coverHeaders('not-a-provider'), null);
});

test('every build cover profile has a header cover', () => {
  assert.ok(coverProviders.length >= 5);
  for (const provider of coverProviders) {
    const headers = coverHeaders(provider);
    assert.ok(headers, `missing header cover for ${provider}`);
    assert.ok(Object.keys(headers).length > 0);
  }
});

test('header covers only add inert informational headers', () => {
  for (const provider of coverProviders) {
    for (const [name, value] of Object.entries(coverHeaders(provider)!)) {
      assert.equal(name, name.toLowerCase(), `${provider}: header names are lowercase`);
      assert.equal(PROTECTED_HEADERS.has(name), false, `${provider}: ${name} must not be covered`);
      assert.equal(typeof value, 'string');
      assert.ok(value.length > 0, `${provider}: ${name} has a value`);
      assert.doesNotMatch(value, /\r|\n/, `${provider}: ${name} must not inject a new header`);
    }
  }
});

test('cloudflare cover looks like an edge response', () => {
  const headers = coverHeaders('cloudflare')!;
  assert.equal(headers.server, 'cloudflare');
  assert.match(headers['cf-ray'], /^[\da-f]{16}-[A-Z]{3}$/);
  assert.ok(['HIT', 'MISS', 'DYNAMIC', 'EXPIRED', 'REVALIDATED'].includes(headers['cf-cache-status']));
});

test('aws cover looks like cloudfront backed by s3', () => {
  const headers = coverHeaders('aws')!;
  assert.equal(headers.server, 'AmazonS3');
  assert.match(headers.via, /^1\.1 [\da-f]{32}\.cloudfront\.net \(CloudFront\)$/);
  assert.match(headers['x-amz-cf-id'], /^[\w-]+==$/);
  assert.match(headers['x-amz-cf-pop'], /^[A-Z]{3}\d{1,2}-[A-Z]\d$/);
  assert.match(headers['x-cache'], /cloudfront$/);
});

test('gcp cover carries a trace context', () => {
  const headers = coverHeaders('gcp')!;
  assert.equal(headers.server, 'Google Frontend');
  assert.equal(headers.via, '1.1 google');
  assert.match(headers['x-cloud-trace-context'], /^[\da-f]{32}\/[\da-f]{16};o=[01]$/);
});

test('dynamic fields are actually random', () => {
  const rays = new Set(Array.from({ length: 8 }, () => coverHeaders('cloudflare')!['cf-ray']));
  assert.ok(rays.size > 1);
});
