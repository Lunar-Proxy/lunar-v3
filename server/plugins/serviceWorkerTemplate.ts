export type ServiceWorkerConfig = {
  controllerScript: string;
  prefix: string;
  virtualWasm: string;
  wasmAsset: string;
  staticBuild: boolean;
};

export function renderServiceWorker(template: string, config: ServiceWorkerConfig): string {
  const replacements: Record<string, string> = {
    CONTROLLER_SW: config.controllerScript,
    PREFIX: config.prefix,
    VIRTUAL_WASM: config.virtualWasm,
    STATIC_WASM: config.wasmAsset,
    STATIC_BUILD: String(config.staticBuild),
  };
  const output = template.replace(/__([A-Z_]+)__/g, (token, key: string) => {
    const value = replacements[key];
    if (value === undefined) throw new Error(`Unknown service-worker template token: ${token}`);
    return JSON.stringify(value).slice(1, -1);
  });
  if (/__[A-Z_]+__/.test(output)) throw new Error('Unresolved service-worker template token');
  return output;
}
