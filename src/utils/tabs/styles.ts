import { shadow } from './state';

export function inject() {
  const el = document.createElement('style');
  el.textContent = `
@keyframes tab-pop {
  0% { opacity: 0; transform: translateY(-6px) scale(0.98); }
  100% { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes tab-spin {
  100% { transform: rotate(360deg); }
}
#tabs button[data-id] { position: relative; z-index: 0; }
#tabs button[data-id][data-active="true"] { z-index: 1; }
#tabs button[data-loading="true"] [data-tab-icon] svg { animation: tab-spin 700ms linear infinite; }
[data-tab-favicon] { width:18px; height:18px; object-fit:contain; flex-shrink:0; border-radius:2px; display:block; }

.url-bar {
  position: relative;
  z-index: 50;
}
#suggestions {
  overscroll-behavior: contain;
}
.url-bar input:focus {
  outline: none;
  caret-color: var(--color-text-default);
}

.tab-btn {
  transition: background-color 150ms ease, border-color 150ms ease;
}

.separator[data-hide="true"] {
  opacity: 0 !important;
}
.tab-btn[data-active="true"] {
  background-color: var(--color-bg-overlay) !important;
  border-color: rgba(166, 173, 200, 0.75) !important;
}
.tab-btn[data-active="true"]:hover {
  background-color: var(--color-bg-overlay) !important;
}
.tab-btn[data-active="false"] {
  background-color: var(--color-bg-hover);
}
.tab-btn[data-active="false"]:hover {
  background-color: var(--color-bg-surface);
}
`;
  shadow.insertBefore(el, shadow.firstChild);
}
