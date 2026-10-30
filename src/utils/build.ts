export function routePrefix(): string {
  try {
    if (typeof __LUNAR_PREFIX__ === 'string' && __LUNAR_PREFIX__) return __LUNAR_PREFIX__;
  } catch {}
  return ['/', 'v1/'].join('');
}

export function engineCore(): string {
  try {
    if (typeof __LUNAR_ENGINE_CORE__ === 'string' && __LUNAR_ENGINE_CORE__)
      return __LUNAR_ENGINE_CORE__;
  } catch {}
  return ['/', 'v1/', 'engine/core.js'].join('');
}

export function engineWasm(): string {
  try {
    if (typeof __LUNAR_ENGINE_WASM__ === 'string' && __LUNAR_ENGINE_WASM__)
      return __LUNAR_ENGINE_WASM__;
  } catch {}
  return ['/', 'v1/', 'engine/w.wasm'].join('');
}

export function engineController(): string {
  try {
    if (typeof __LUNAR_ENGINE_CONTROLLER__ === 'string' && __LUNAR_ENGINE_CONTROLLER__)
      return __LUNAR_ENGINE_CONTROLLER__;
  } catch {}
  return ['/', 'v1/', 'engine/controller.js'].join('');
}

export function engineInject(): string {
  try {
    if (typeof __LUNAR_ENGINE_INJECT__ === 'string' && __LUNAR_ENGINE_INJECT__)
      return __LUNAR_ENGINE_INJECT__;
  } catch {}
  return ['/', 'v1/', 'engine/controller.inject.js'].join('');
}

export function virtualWasmPath(): string {
  try {
    if (typeof __LUNAR_VIRTUAL_WASM__ === 'string' && __LUNAR_VIRTUAL_WASM__) {
      return __LUNAR_VIRTUAL_WASM__;
    }
  } catch {}
  return 'wasm.wasm.js';
}

export function swScript(): string {
  try {
    if (typeof __LUNAR_SW__ === 'string' && __LUNAR_SW__) return __LUNAR_SW__;
  } catch {}
  return ['/', 'sw.js'].join('');
}
