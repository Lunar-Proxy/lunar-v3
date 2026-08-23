import { shadow } from './state';

const STYLE_ID = 'lunar-tab-styles';

export function inject() {
  if (shadow().getElementById?.(STYLE_ID)) return;

  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = `
@keyframes tab-pop {
  0% { opacity: 0; transform: translateY(-6px) scale(0.98); }
  100% { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes tab-spin {
  100% { transform: rotate(360deg); }
}
#tabs button[data-id] { position: relative; z-index: 0; }
#tabs button[data-id] { width: 160px; min-width: 90px; height: 34px; flex-shrink: 0; }
#tabs button[data-id][data-active="true"] { z-index: 1; }
#tabs button[data-id][data-loading="true"] [data-tab-icon] svg { animation: tab-spin 700ms linear infinite; }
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
.tab-btn [data-close] {
  background: transparent;
  color: var(--color-text-subtle);
  transition: background-color 150ms ease, color 150ms ease, opacity 150ms ease;
}
.tab-btn [data-close]:hover {
  background-color: rgba(108,112,134,0.35);
  color: var(--color-text-default);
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
.tab-btn {
  line-height: 1;
}
.tab-btn:focus {
  outline: none;
}
.tab-btn:focus-visible {
  outline: 2px solid var(--color-iris);
  outline-offset: 1px;
}
.tab-btn [data-tab-icon] {
  align-self: center;
}
.tab-btn [data-tab-icon] svg {
  width: 16px;
  height: 16px;
}
.tab-btn [data-title] {
  align-self: center;
  line-height: 1;
  padding-top: 1px;
}
`;
  shadow().insertBefore(el, shadow().firstChild);
}
