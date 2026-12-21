let settingsModule: Promise<typeof import('./settings')> | null = null;

export const loadSettings = () => (settingsModule ??= import('./settings'));

const onOpen = () => {
  void loadSettings().then(module => {
    window.removeEventListener('_s1', onOpen);
    module.openSettings();
  });
};

window.addEventListener('_s1', onOpen);
