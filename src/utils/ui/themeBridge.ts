const parentOrigin = location.origin;

window.addEventListener('message', event => {
  if (event.origin !== parentOrigin || event.source !== window.parent) return;
  if (event.data?.type !== 'theme-update' || !event.data.variables) return;

  for (const [property, value] of Object.entries(event.data.variables)) {
    if (!property.startsWith('--color-') || typeof value !== 'string') continue;
    document.documentElement.style.setProperty(property, value);
  }
});

if (window.parent !== window) {
  window.parent.postMessage({ type: 'theme-request' }, parentOrigin);
}
