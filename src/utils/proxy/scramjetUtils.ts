type ScramjetUtils = typeof import('@mercuryworkshop/scramjet-utils');

let pending: Promise<ScramjetUtils> | null = null;

export function loadScramjetUtils(): Promise<ScramjetUtils> {
  pending ??= (async () => {
    const core = window.$scramjet?.versionInfo;
    const controller = window.$scramjetController?.versionInfo;
    const coreVersion = core?.version;
    const controllerVersion = controller?.version;
    if (core) core.version = '2.1.0';
    if (controller) controller.version = '0.1.0';
    try {
      return await import('@mercuryworkshop/scramjet-utils');
    } finally {
      if (core) core.version = coreVersion ?? '';
      if (controller) controller.version = controllerVersion ?? '';
    }
  })().catch(error => {
    pending = null;
    throw error;
  });
  return pending;
}
