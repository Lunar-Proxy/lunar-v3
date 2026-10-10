declare module '@mercuryworkshop/wisp-js/server';
declare module 'blowfish' {
  const c: any;
  export default c;
}

declare const VERSION: number;
declare const HASH: string;
declare const DEPLOYMENT: 'Self Hosting' | 'BYOD';
declare const __LUNAR_WISP_PATH__: string;
declare const __LUNAR_BUILD_ID__: string;
declare const __LUNAR_FRAME_ENABLED__: boolean;
declare const __LUNAR_FRAME__: import('./utils/frame-codec').FrameCodecConfig;
declare const __LUNAR_PREFIX__: string;
declare const __LUNAR_ENGINE_CORE__: string;
declare const __LUNAR_ENGINE_WASM__: string;
declare const __LUNAR_ENGINE_CONTROLLER__: string;
declare const __LUNAR_ENGINE_SW__: string;
declare const __LUNAR_ENGINE_INJECT__: string;
declare const __LUNAR_SW__: string;

interface ScramjetControllerClass {
  new (opts: {
    serviceworker: ServiceWorker;
    transport: unknown;
    config: {
      prefix: string;
      scramjetPath: string;
      injectPath: string;
      wasmPath: string;
      virtualWasmPath: string;
      codec: {
        encode: any;
        decode: any;
      };
    };
    scramjetConfig: {
      flags: Record<string, boolean>;
      siteFlags: Record<string, unknown>;
      maskedfiles: string[];
    };
  }): ScramjetControllerInstance;
}

interface ScramjetFrame {
  go(url: string): void;
  reload(): void;
}

interface ScramjetControllerInstance {
  wait(): Promise<void>;
  createFrame(frame: HTMLIFrameElement, opts?: { plugins?: unknown[] }): ScramjetFrame;
}

interface ScramjetControllerGlobal {
  shouldRoute(url: string): boolean;
  route(url: string): string;
  Controller: ScramjetControllerClass;
}

interface ConfigAPI {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<unknown>;
  init(): Promise<void>;
  store: LocalForage;
  extensions: LocalForage;
  bookmarks: LocalForage;
  games: LocalForage;
}

interface ScramjetCodec {
  encode(url: string): string;
  decode(url: string): string;
}

interface ScramjetConfig {
  prefix: string;
  codec: ScramjetCodec;
}

interface Window {
  shadow: ShadowRoot;
  replaceIcons: ((scope?: ParentNode) => void) | undefined;
  $scramjetController: ScramjetControllerGlobal;
  __go: (path: string) => void;
}
