export async function createSkipViewTransitionsPlugin(): Promise<any> {
  const { ManagedPlugin } = await import('@mercuryworkshop/scramjet-controller');
  // youtube is broken, this fixes it; caused by chrome bug
  return new (class extends ManagedPlugin {
    constructor() {
      super('skip-view-transitions', []);
    }

    install(frame: any): void {
      this.tap(frame.hooks.init.post, (context: any) => {
        context.client.Proxy('Document.prototype.startViewTransition', {
          apply(ctx: any) {
            ctx.call().skipTransition();
          },
        });
      });
    }
  })();
}
