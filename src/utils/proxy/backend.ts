import configAPI from '../config/config';
import { codec } from './codec';
import { createFrameCodec, installSocketCodec } from './frame-codec';
import {
  engineController,
  engineCore,
  engineInject,
  engineWasm,
  routePrefix,
  swScript,
  virtualWasmPath,
} from '../build';

function getController(): ScramjetControllerGlobal {
  return window.$scramjetController;
}

const config: ScramjetConfig = {
  prefix: routePrefix(),
  codec,
};

class ScramjetWrapper {
  instance: ScramjetControllerInstance | null = null;
  private transport: any | null = null;
  private transportWisp: string | null = null;
  private transportPromise: Promise<any> | null = null;
  private transportPromiseWisp: string | null = null;
  private transportKind: string | null = null;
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
      const endpoint = new URL(__LUNAR_WISP_PATH__, location.origin);
      endpoint.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const target = endpoint.href;
      installSocketCodec(url => url === target, createFrameCodec(__LUNAR_FRAME__));
      this.frameInstalled = true;
    } catch (error) {
      console.warn('[proxy] binary framing is disabled: invalid frame configuration', error);
      this.frameInstalled = true;
    }
  }

  private async loadRuntimeScript(src: string): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.async = false;
      script.src = src;
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        reject(new Error(`Failed to load Scramjet runtime: ${src}`));
      };
      (document.head ?? document.documentElement).appendChild(script);
    });
  }

  private async ensureRuntime(): Promise<void> {
    if (window.$scramjetController?.Controller) return;
    if (!this.runtimePromise) {
      this.runtimePromise = (async () => {
        if (!window.$scramjet) await this.loadRuntimeScript(engineCore());
        if (!window.$scramjetController?.Controller) {
          await this.loadRuntimeScript(engineController());
        }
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

  async getTransport(): Promise<any> {
    this.ensureFrameCodec();
    const wisp = (await configAPI.get('wisp')) as string;
    const kind = (await configAPI.get('transport')) === 'epoxy' ? 'epoxy' : 'libcurl';
    if (this.transport && this.transportWisp === wisp && this.transportKind === kind)
      return this.transport;
    if (this.transportPromise && this.transportPromiseWisp === `${kind}:${wisp}`)
      return this.transportPromise;

    const previous = this.transport as { close?: () => unknown } | null;
    let promise!: Promise<any>;
    promise = (async () => {
      const transport =
        kind === 'libcurl'
          ? new (await import('@mercuryworkshop/libcurl-transport')).default({ wisp })
          : new (await import('@mercuryworkshop/epoxy-transport')).default({ wisp });
      await transport.init();
      if (this.transportPromise === promise) {
        this.transport = transport;
        this.transportWisp = wisp;
        this.transportKind = kind;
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
    if (!this.instance) return;
    const transport = await this.getTransport();
    (
      this.instance as ScramjetControllerInstance & { setTransport: (transport: any) => void }
    ).setTransport(transport);
  }

  async prepareServiceWorker(): Promise<ServiceWorker> {
    const controller = navigator.serviceWorker.controller;
    if (controller) {
      void navigator.serviceWorker
        .register(swScript(), { scope: '/', updateViaCache: 'none' })
        .catch(() => {});
      return controller;
    }
    if (!this.serviceWorkerPromise) {
      this.serviceWorkerPromise = navigator.serviceWorker
        .register(swScript(), { scope: '/', updateViaCache: 'none' })
        .then(registration => this.waitForController(registration))
        .catch(error => {
          this.serviceWorkerPromise = null;
          throw error;
        });
    }
    return this.serviceWorkerPromise;
  }

  private async waitForController(registration: ServiceWorkerRegistration): Promise<ServiceWorker> {
    if (navigator.serviceWorker.controller) return navigator.serviceWorker.controller;

    return new Promise<ServiceWorker>((resolve, reject) => {
      let settled = false;
      let timeout = 0;
      const cleanup = () => {
        window.clearTimeout(timeout);
        navigator.serviceWorker.removeEventListener('controllerchange', finish);
        active?.removeEventListener('statechange', finish);
      };
      const finish = () => {
        const controller = navigator.serviceWorker.controller;
        if (!controller || settled) return;
        settled = true;
        cleanup();
        resolve(controller);
      };
      const active = registration.active ?? registration.installing ?? registration.waiting;
      timeout = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('Service worker did not take control'));
      }, 5000);
      navigator.serviceWorker.addEventListener('controllerchange', finish);
      active?.addEventListener('statechange', finish);
      finish();
    });
  }

  async init(): Promise<ScramjetControllerInstance | null> {
    if (this.instance) return this.instance;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      await this.ensureRuntime();
      const sw = await this.prepareServiceWorker();
      const transport = await this.getTransport();

      const Controller = getController().Controller;
      const controller = new Controller({
        serviceworker: sw,
        transport,
        config: {
          prefix: config.prefix,
          codec: config.codec,
          scramjetPath: engineCore(),
          injectPath: engineInject(),
          wasmPath: engineWasm(),
          virtualWasmPath: virtualWasmPath(),
        },
        scramjetConfig: {
          flags: {
            syncxhr: false,
            strictRewrites: true,
            rewriterLogs: false,
            captureErrors: false,
            cleanErrors: false,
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

      await controller.wait();
      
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
