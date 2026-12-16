const parentOrigin = location.origin;

function syncThemeColor(): void {
  try {
    const background = document.documentElement.style.getPropertyValue('--color-bg-default');
    if (!background) return;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background);
  } catch {}
}

function applyFromParent(): void {
  try {
    const style = window.parent.document.documentElement?.style;
    if (!style) return;
    for (let index = 0; index < style.length; index++) {
      const property = style.item(index);
      if (!property.startsWith('--color-')) continue;
      document.documentElement.style.setProperty(property, style.getPropertyValue(property));
    }
    syncThemeColor();
  } catch {}
}

applyFromParent();

window.addEventListener('message', event => {
  if (event.origin !== parentOrigin || event.source !== window.parent) return;
  if (event.data?.type !== 'theme-update' || !event.data.variables) return;

  for (const [property, value] of Object.entries(event.data.variables)) {
    if (!property.startsWith('--color-') || typeof value !== 'string') continue;
    document.documentElement.style.setProperty(property, value);
  }
  syncThemeColor();
});

if (window.parent !== window) {
  window.parent.postMessage({ type: 'theme-request' }, parentOrigin);
}
