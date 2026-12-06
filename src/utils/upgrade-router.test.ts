import assert from 'node:assert/strict';
import test from 'node:test';
import { routeUpgrade } from './upgrade-router';

type Network = { path: string; id?: string };

function route(requestUrl: string | undefined, builds: Array<{ network?: Network }>) {
  const routed: Network[] = [];
  let rejected = false;
  routeUpgrade(
    requestUrl,
    builds,
    network => routed.push(network),
    () => {
      rejected = true;
    },
  );
  return { routed, rejected };
}

test('routes an upgrade to the matching network path', () => {
  const { routed, rejected } = route('/wisp/', [
    { network: { path: '/wisp/' } },
    { network: { path: '/other/' } },
  ]);
  assert.deepEqual(routed, [{ path: '/wisp/' }]);
  assert.equal(rejected, false);
});

test('ignores the query string and hash when matching', () => {
  const { routed } = route('/wisp/?token=abc#frag', [{ network: { path: '/wisp/' } }]);
  assert.deepEqual(routed, [{ path: '/wisp/' }]);
});

test('prefers the last matching build, like a shadowed override', () => {
  const { routed } = route('/wisp/', [
    { network: { path: '/wisp/', id: 'first' } },
    { network: { path: '/wisp/', id: 'second' } },
  ]);
  assert.equal(routed.length, 1);
  assert.equal(routed[0].id, 'second');
});

test('skips builds without a network entry', () => {
  const { routed, rejected } = route('/wisp/', [{}, { network: { path: '/wisp/' } }]);
  assert.deepEqual(routed, [{ path: '/wisp/' }]);
  assert.equal(rejected, false);
});

test('rejects unmatched, missing, or malformed request urls', () => {
  assert.deepEqual(route('/nope', [{ network: { path: '/wisp/' } }]), {
    routed: [],
    rejected: true,
  });
  assert.deepEqual(route(undefined, [{ network: { path: '/wisp/' } }]), {
    routed: [],
    rejected: true,
  });
  assert.deepEqual(route('/wisp/', []), { routed: [], rejected: true });
});
