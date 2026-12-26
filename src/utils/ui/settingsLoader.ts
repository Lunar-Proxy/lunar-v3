let settingsModule: Promise<typeof import('./settings')> | null = null;

export const loadSettings = () => {
  settingsModule ??= import('./settings').catch(error => {
    settingsModule = null;
    throw error;
  });
  return settingsModule;
};

const onOpen = () => {
  void loadSettings()
    .then(module => {
      window.removeEventListener('_s1', onOpen);
      module.openSettings();
    })
    .catch(() => {});
};

window.addEventListener('_s1', onOpen);
