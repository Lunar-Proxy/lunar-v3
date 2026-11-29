const parentOrigin = location.origin;
let themeTransitionTimer = 0;

window.addEventListener('message', event => {
  if (event.origin !== parentOrigin || event.source !== window.parent) return;
  if (event.data?.type !== 'lunar-theme-update' || !event.data.variables) return;

  window.clearTimeout(themeTransitionTimer);
  document.documentElement.classList.add('theme-transition');
  for (const [property, value] of Object.entries(event.data.variables)) {
    if (!property.startsWith('--color-') || typeof value !== 'string') continue;
    document.documentElement.style.setProperty(property, value);
  }
  themeTransitionTimer = window.setTimeout(() => {
    document.documentElement.classList.remove('theme-transition');
  }, 220);
});

if (window.parent !== window) {
  window.parent.postMessage({ type: 'lunar-theme-request' }, parentOrigin);
}
