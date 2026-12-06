import assert from 'node:assert/strict';
import test from 'node:test';
import {
  engineController,
  engineCore,
  engineInject,
  engineWasm,
  routePrefix,
  swScript,
  virtualWasmPath,
} from './build';

type BuildGlobals = Record<string, unknown>;
const globals = globalThis as BuildGlobals;
const KEYS = [
  '__LUNAR_PREFIX__',
  '__LUNAR_ENGINE_CORE__',
  '__LUNAR_ENGINE_WASM__',
  '__LUNAR_ENGINE_CONTROLLER__',
  '__LUNAR_ENGINE_INJECT__',
  '__LUNAR_VIRTUAL_WASM__',
  '__LUNAR_SW__',
];

function withGlobals(values: BuildGlobals, run: () => void): void {
  const previous = KEYS.map(key => [key, globals[key]] as const);
  for (const key of KEYS) delete globals[key];
  Object.assign(globals, values);
  try {
    run();
  } finally {
    for (const key of KEYS) delete globals[key];
    for (const [key, value] of previous) if (value !== undefined) globals[key] = value;
  }
}

test('falls back to the default build paths when the defines are missing', () => {
  withGlobals({}, () => {
    assert.equal(routePrefix(), '/v1/');
    assert.equal(engineCore(), '/v1/engine/core.js');
    assert.equal(engineWasm(), '/v1/engine/w.wasm');
    assert.equal(engineController(), '/v1/engine/controller.js');
    assert.equal(engineInject(), '/v1/engine/controller.inject.js');
    assert.equal(virtualWasmPath(), 'wasm.wasm.js');
    assert.equal(swScript(), '/sw.js');
  });
});

test('uses the injected build paths when they are present', () => {
  withGlobals(
    {
      __LUNAR_PREFIX__: '/edge/abc/',
      __LUNAR_ENGINE_CORE__: '/edge/abc/core.js',
      __LUNAR_ENGINE_WASM__: '/edge/abc/core.wasm',
      __LUNAR_ENGINE_CONTROLLER__: '/edge/abc/control.js',
      __LUNAR_ENGINE_INJECT__: '/edge/abc/inject.js',
      __LUNAR_VIRTUAL_WASM__: 'virtual.js',
      __LUNAR_SW__: '/edge/sw.js',
    },
    () => {
      assert.equal(routePrefix(), '/edge/abc/');
      assert.equal(engineCore(), '/edge/abc/core.js');
      assert.equal(engineWasm(), '/edge/abc/core.wasm');
      assert.equal(engineController(), '/edge/abc/control.js');
      assert.equal(engineInject(), '/edge/abc/inject.js');
      assert.equal(virtualWasmPath(), 'virtual.js');
      assert.equal(swScript(), '/edge/sw.js');
    },
  );
});

test('ignores empty defines', () => {
  withGlobals({ __LUNAR_PREFIX__: '', __LUNAR_SW__: '' }, () => {
    assert.equal(routePrefix(), '/v1/');
    assert.equal(swScript(), '/sw.js');
  });
});
