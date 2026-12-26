import { withTimeout } from '../async';
import configAPI, { fallbackWispUrl } from '../config/config';
import { readStored, writeStored } from '../storage';
import { codec } from './codec';
import { createFrameCodec, installSocketCodec } from './frame-codec';
import {
  appBasePath,
  appUrl,
  engineController,
  engineCore,
  engineInject,
  engineWasm,
  routePrefix,
  swScript,
  virtualWasmPath,
} from '../build';

const config: ScramjetConfig = {
  prefix: appUrl(routePrefix()),
  codec,
};

const BUILD_KEY = 'lunar.swBuild';

const pruneStale = (expected: string) =>
  import('./staleRegistrations')
    .then(({ pruneStaleRegistrations }) => pruneStaleRegistrations(expected, false))
    .catch(() => undefined);

function currentBuildId(): string {
  try {
    return typeof __LUNAR_BUILD_ID__ === 'string' ? __LUNAR_BUILD_ID__ : '';
  } catch {
    return '';
  }
}

function normalizeWispUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:') url.protocol = 'wss:';
    else if (url.protocol === 'http:') url.protocol = 'ws:';
    if (!url.pathname.endsWith('/')) url.pathname += '/';
    return url.href;
  } catch {
    return value;
  }
}

class ScramjetWrapper {
  instance: ScramjetControllerInstance | null = null;
  private transport: any | null = null;
  private transportWisp: string | null = null;
  private transportPromise: Promise<any> | null = null;
  private transportPromiseWisp: string | null = null;
  private transportKind: string | null = null;
  private transportCreatedAt = 0;
  private transportWatched = false;
  private initPromise: Promise<ScramjetControllerInstance | null> | null = null;
  private runtimePromise: Promise<void> | null = null;
  private serviceWorkerPromise: Promise<ServiceWorker> | null = null;
  private frameInstalled = false;

  getConfig(): ScramjetConfig {
    return config;
  }

  private ensureFrameCodec(): void {
    if (this.frameInstalled) return;
    try {
      const endpoint = new URL(appUrl(__LUNAR_WISP_PATH__), location.origin);
      endpoint.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const target = endpoint.href;
      installSocketCodec(url => url === target, createFrameCodec(__LUNAR_FRAME__));
      this.frameInstalled = true;
    } catch (error) {
      console.warn('[proxy] binary framing is disabled: invalid frame configuration', error);
      this.frameInstalled = true;
    }
  }

  private async loadRuntimeScripts(sources: string[]): Promise<void> {
    const parent = document.head ?? document.documentElement;
    await Promise.all(
      sources.map(
        src =>
          new Promise<void>((resolve, reject) => {
            const script = document.createElement('script');
            script.async = false;
            script.src = src;
            script.onload = () => resolve();
            script.onerror = () => {
              script.remove();
              reject(new Error(`Failed to load Scramjet runtime: ${src}`));
            };
            parent.appendChild(script);
          }),
      ),
    );
  }

  private async ensureRuntime(): Promise<void> {
    if (window.$scramjetController?.Controller) return;
    if (!this.runtimePromise) {
      this.runtimePromise = (async () => {
        const sources: string[] = [];
        if (!window.$scramjet) sources.push(appUrl(engineCore()));
        if (!window.$scramjetController?.Controller) sources.push(appUrl(engineController()));
        if (sources.length) await this.loadRuntimeScripts(sources);
        if (!window.$scramjetController?.Controller) {
          throw new Error('Scramjet controller did not initialize');
        }
      })().catch(error => {
        this.runtimePromise = null;
        throw error;
      });
    }
    await this.runtimePromise;
  }

  private watchTransport(): void {
    if (this.transportWatched) return;
    this.transportWatched = true;
    window.addEventListener('lunar:wisp-closed', () => {
      if (Date.now() - this.transportCreatedAt < 3000) return;
      const previous = this.transport as { close?: () => unknown } | null;
      if (!previous) return;
      this.transport = null;
      this.transportWisp = null;
      this.transportKind = null;
      try {
        void Promise.resolve(previous.close?.()).catch(() => undefined);
      } catch {}
      void this.applyTransport().catch(() => {
        window.setTimeout(() => {
          if (!this.transport) void this.applyTransport().catch(() => undefined);
        }, 1500);
      });
    });
  }

  async getTransport(): Promise<any> {
    this.ensureFrameCodec();
    this.watchTransport();
    const [wispValue, transportValue] = await Promise.all([
      configAPI.get('relay'),
      configAPI.get('transport'),
    ]);
    const wisp = normalizeWispUrl(wispValue as string);
    const kind = transportValue === 'fast' || transportValue === 'epoxy' ? 'epoxy' : 'libcurl';
    if (this.transport && this.transportWisp === wisp && this.transportKind === kind)
      return this.transport;
    if (this.transportPromise && this.transportPromiseWisp === `${kind}:${wisp}`)
      return this.transportPromise;

    const previous = this.transport as { close?: () => unknown } | null;
    let promise!: Promise<any>;
    promise = (async () => {
      const connect = async (endpoint: string): Promise<any> => {
        const transport =
          kind === 'libcurl'
            ? new (await import('@mercuryworkshop/libcurl-transport')).default({ wisp: endpoint })
            : new (await import('@mercuryworkshop/epoxy-transport')).default({ wisp: endpoint });
        await transport.init();
        return transport;
      };
      const fallback = fallbackWispUrl();
      let transport: any;
      try {
        transport = await connect(wisp);
      } catch {
        transport = await connect(fallback);
      }
      if (this.transportPromise === promise) {
        this.transport = transport;
        this.transportWisp = wisp;
        this.transportKind = kind;
        this.transportCreatedAt = Date.now();
        this.transportPromise = null;
        this.transportPromiseWisp = null;
        if (previous && previous !== transport) {
          try {
            await previous.close?.();
          } catch {}
        }
      } else {
        try {
          await (transport as { close?: () => unknown }).close?.();
        } catch {}
        return this.getTransport();
      }
      return transport;
    })();
    this.transportPromise = promise;
    this.transportPromiseWisp = `${kind}:${wisp}`;
    promise.catch(() => {
      if (this.transportPromise === promise) {
        this.transportPromise = null;
        this.transportPromiseWisp = null;
      }
    });
    return promise;
  }

  async applyTransport(): Promise<void> {
    if (!this.instance && this.initPromise) {
      try {
        await this.initPromise;
      } catch {
        return;
      }
    }
    if (!this.instance) return;
    const transport = await this.getTransport();
    (
      this.instance as ScramjetControllerInstance & { setTransport: (transport: any) => void }
    ).setTransport(transport);
  }

  private async refreshServiceWorker(controller: ServiceWorker): Promise<ServiceWorker> {
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) return controller;
      await registration.update().catch(() => undefined);
      if (!registration.installing && !registration.waiting) return controller;
      return await new Promise<ServiceWorker>(resolve => {
        let done = false;
        const settle = () => {
          if (done) return;
          done = true;
          window.clearTimeout(timer);
          navigator.serviceWorker.removeEventListener('controllerchange', settle);
          resolve(navigator.serviceWorker.controller ?? controller);
        };
        const timer = window.setTimeout(settle, 8000);
        navigator.serviceWorker.addEventListener('controllerchange', settle);
      });
    } catch {
      return controller;
    }
  }

  async prepareServiceWorker(): Promise<ServiceWorker> {
    const expected = new URL(appUrl(swScript()), location.origin).href;
    const controller = navigator.serviceWorker.controller;
    if (controller?.scriptURL === expected && controller.state !== 'redundant') {
      void pruneStale(expected);
      const buildId = currentBuildId();
      if (buildId && readStored<string>(BUILD_KEY, '') === buildId) return controller;
      const worker = await this.refreshServiceWorker(controller);
      if (buildId) writeStored(BUILD_KEY, buildId);
      return worker;
    }
    this.serviceWorkerPromise ??= (async () => {
      await pruneStale(expected);
      const registration = await navigator.serviceWorker.register(expected, {
        scope: appBasePath(),
        updateViaCache: 'none',
      });
      return this.waitForController(registration, expected);
    })().catch(error => {
      this.serviceWorkerPromise = null;
      throw error;
    });
    return this.serviceWorkerPromise;
  }

  private async waitForController(
    registration: ServiceWorkerRegistration,
    expected: string,
  ): Promise<ServiceWorker> {
    const current = navigator.serviceWorker.controller;
    if (current?.scriptURL === expected) return current;

    const activate = (worker: ServiceWorker | null) => {
      try {
        worker?.postMessage({ type: 'SKIP_WAITING' });
      } catch {}
    };
    activate(registration.waiting);
    activate(registration.installing);

    return new Promise<ServiceWorker>((resolve, reject) => {
      let settled = false;
      let timeout = 0;
      let watched: ServiceWorker | null = null;

      const cleanup = () => {
        window.clearTimeout(timeout);
        navigator.serviceWorker.removeEventListener('controllerchange', check);
        registration.removeEventListener('updatefound', watchState);
        watched?.removeEventListener('statechange', check);
      };
      const settle = (worker: ServiceWorker) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(worker);
      };
      const check = () => {
        if (settled) return;
        const controller = navigator.serviceWorker.controller;
        if (controller?.scriptURL === expected) return settle(controller);
        const active = registration.active;
        if (active?.scriptURL === expected && active.state === 'activated') settle(active);
      };
      function watchState() {
        const worker = registration.installing ?? registration.waiting;
        if (!worker || worker === watched) return;
        watched?.removeEventListener('statechange', check);
        watched = worker;
        watched.addEventListener('statechange', check);
      }
      timeout = window.setTimeout(() => {
        if (settled) return;
        const active = registration.active;
        if (active?.scriptURL === expected) return settle(active);
        settled = true;
        cleanup();
        reject(new Error('Service worker did not take control'));
      }, 15000);
      navigator.serviceWorker.addEventListener('controllerchange', check);
      registration.addEventListener('updatefound', watchState);
      watchState();
      check();
    });
  }

  async init(): Promise<ScramjetControllerInstance | null> {
    if (this.instance) {
      if (!this.transport) {
        try {
          const transport = await this.getTransport();
          (
            this.instance as ScramjetControllerInstance & {
              setTransport: (transport: any) => void;
            }
          ).setTransport(transport);
        } catch {}
      }
      return this.instance;
    }
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const [, sw, transport] = await Promise.all([
        withTimeout(this.ensureRuntime(), 15000, 'Browser runtime did not load'),
        withTimeout(this.prepareServiceWorker(), 20000, 'Service worker did not become ready'),
        withTimeout(this.getTransport(), 15000, 'Proxy transport did not connect'),
      ]);

      const Controller = window.$scramjetController.Controller;
      const createController = (serviceworker: ServiceWorker) =>
        new Controller({
          serviceworker,
          transport,
          config: {
            prefix: config.prefix,
            codec: config.codec,
            scramjetPath: appUrl(engineCore()),
            injectPath: appUrl(engineInject()),
            wasmPath: appUrl(engineWasm()),
            virtualWasmPath: appUrl(virtualWasmPath()),
          },
          scramjetConfig: {
            flags: {
              syncxhr: false,
              rewriterLogs: false,
              captureErrors: false,
              cleanErrors: true,
              scramitize: false,
              sourcemaps: true,
              destructureRewrites: true,
              allowInvalidJs: true,
              debugTrampolines: false,
              allowFailedIntercepts: true,
              encapsulateWorkers: true,
              debugSourceURL: false,
            },
            siteFlags: {},
            maskedfiles: [],
          },
        });

      const waitController = (target: any, ms: number) =>
        new Promise<void>((resolve, reject) => {
          const timer = window.setTimeout(
            () => reject(new Error('Scramjet controller did not become ready')),
            ms,
          );
          target.wait().then(
            () => {
              window.clearTimeout(timer);
              resolve();
            },
            (error: unknown) => {
              window.clearTimeout(timer);
              reject(error);
            },
          );
        });
      let controller = createController(sw);
      try {
        await waitController(controller, 8000);
      } catch {
        this.serviceWorkerPromise = null;
        controller = createController(await this.prepareServiceWorker());
        await waitController(controller, 8000);
      }

      try {
        delete (window.history as unknown as Record<string, unknown>).pushState;
        delete (window.history as unknown as Record<string, unknown>).replaceState;
      } catch {}
      this.instance = controller;
      return controller;
    })();

    try {
      return await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }
}

const wrapper = new ScramjetWrapper();
export { wrapper };
