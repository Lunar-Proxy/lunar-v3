import configAPI from './config/config';
import { codec } from './codec';
import { createFrameCodec, installWebSocketCodec } from './frame-codec';
import { engineCore, engineInject, engineWasm, routePrefix, swScript } from './build';

function getController(): ScramjetControllerGlobal {
  return (window as any).$scramjetController as ScramjetControllerGlobal;
}

const config: ScramjetConfig = {
  prefix: routePrefix(),
  codec,
};

class ScramjetWrapper {
  instance: ScramjetControllerInstance | null = null;
  private transport: any | null = null;
  private transportWisp: string | null = null;
  private initPromise: Promise<ScramjetControllerInstance | null> | null = null;
  private frameInstalled = false;

  getConfig(): ScramjetConfig {
    return config;
  }

  private ensureFrameCodec(): void {
    if (this.frameInstalled) return;
    try {
      if (typeof __LUNAR_FRAME_ENABLED__ !== 'boolean' || !__LUNAR_FRAME_ENABLED__) return;
      const endpoint = new URL(__LUNAR_WISP_PATH__, location.origin);
      endpoint.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const target = endpoint.href;
      installWebSocketCodec(url => url === target, createFrameCodec(__LUNAR_FRAME__));
      this.frameInstalled = true;
    } catch {}
  }

  async getTransport(): Promise<any> {
    this.ensureFrameCodec();
    const wisp = (await configAPI.get('wisp')) as string;
    if (this.transport && this.transportWisp === wisp) return this.transport;

    const { default: LibcurlClient } = await import('@mercuryworkshop/libcurl-transport');
    const transport = new LibcurlClient({ wisp });
    await transport.init();
    this.transport = transport;
    this.transportWisp = wisp;
    return transport;
  }

  private async waitForController(registration: ServiceWorkerRegistration): Promise<ServiceWorker> {
    if (navigator.serviceWorker.controller) return navigator.serviceWorker.controller;

    return new Promise<ServiceWorker>(resolve => {
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        () => {
          if (navigator.serviceWorker.controller) resolve(navigator.serviceWorker.controller);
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
      const registration = await navigator.serviceWorker.register(swScript(), {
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
          codec: config.codec,
          scramjetPath: engineCore(),
          injectPath: engineInject(),
          wasmPath: engineWasm(),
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
            sourcemaps: false,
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
