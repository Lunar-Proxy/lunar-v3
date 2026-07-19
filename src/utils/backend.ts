import LibcurlClient from '@mercuryworkshop/libcurl-transport';
import configAPI from './config/config';

function getController(): ScramjetControllerGlobal {
  return (window as any).$scramjetController as ScramjetControllerGlobal;
}

const config: ScramjetConfig = {
  prefix: '/v1/',
  codec: {
    encode: (url: string) => encodeURIComponent(url),
    decode: (url: string) => decodeURIComponent(url),
  },
};

class ScramjetWrapper {
  instance: ScramjetControllerInstance | null = null;
  private transport: LibcurlClient | null = null;
  private transportWisp: string | null = null;
  private initPromise: Promise<ScramjetControllerInstance | null> | null = null;

  getConfig(): ScramjetConfig {
    return config;
  }

  async getTransport(): Promise<LibcurlClient> {
    const wisp = (await configAPI.get('wisp')) as string;
    if (this.transport && this.transportWisp === wisp) {
      return this.transport;
    }

    const transport = new LibcurlClient({ wisp });
    await transport.init();
    this.transport = transport;
    this.transportWisp = wisp;
    return transport;
  }

  private async waitForController(registration: ServiceWorkerRegistration): Promise<ServiceWorker> {
    if (navigator.serviceWorker.controller) {
      return navigator.serviceWorker.controller;
    }

    return new Promise<ServiceWorker>(resolve => {
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        () => {
          if (navigator.serviceWorker.controller) {
            resolve(navigator.serviceWorker.controller);
          }
        },
        { once: true },
      );

      const active = registration.active ?? registration.installing ?? registration.waiting;
      if (!active) return;

      active.addEventListener('statechange', function () {
        if (this.state === 'activated' && navigator.serviceWorker.controller) {
          resolve(navigator.serviceWorker.controller);
        }
      });
    });
  }

  async init(): Promise<ScramjetControllerInstance | null> {
    if (this.instance) return this.instance;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const registration = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
      });
      const sw = await this.waitForController(registration);
      const transport = await this.getTransport();

      const Controller = getController().Controller;
      const controller = new Controller({
        serviceworker: sw,
        transport,
        config: {
          prefix: config.prefix,
          scramjetPath: '/v1/engine/core.js',
          injectPath: '/v1/engine/controller.inject.js',
          wasmPath: '/v1/engine/w.wasm',
          virtualWasmPath: 'wasm.wasm.js',
        },
        scramjetConfig: {
          flags: {
            syncxhr: false,
            strictRewrites: true,
            rewriterLogs: false,
            captureErrors: false,
            cleanErrors: true,
            scramitize: false,
            sourcemaps: true,
            destructureRewrites: false,
            allowInvalidJs: false,
            debugTrampolines: false,
            allowFailedIntercepts: true,
            encapsulateWorkers: false,
            debugSourceURL: false,
          },
          siteFlags: {},
          maskedfiles: [],
        },
      });

      await controller.wait();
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
