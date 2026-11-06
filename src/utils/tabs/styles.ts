import { host, prependHost } from '../shadow';

const STYLE_ID = 'lunar-tab-styles';

export function inject() {
  if (host().getElementById?.(STYLE_ID)) return;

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
#navigation-progress {
  position: absolute;
  z-index: 60;
  right: 0;
  bottom: 0;
  left: 0;
  height: 2px;
  overflow: hidden;
  pointer-events: none;
  opacity: 0;
  transition: opacity 120ms ease;
}
#navigation-progress > span {
  display: block;
  width: 0;
  height: 100%;
  background: var(--color-iris);
  transition: width 160ms linear;
}
#navigation-progress[data-state="loading"] {
  opacity: 1;
}
#navigation-progress[data-state="complete"] {
  opacity: 1;
}
#navigation-progress[data-state="complete"] > span {
  width: 100%;
}
#tabs button[data-id] { position: relative; z-index: 0; }
#tabs button[data-id] { width: 145px; min-width: 145px; height: 35px; flex: 0 0 145px; }
.tab-btn[data-active="true"] [data-close] { opacity: 0.72; }
.tab-btn[data-active="true"] [data-close]:hover { opacity: 1; }
#tabs button[data-id][data-active="true"] { z-index: 1; }
.tab-btn[data-loading="true"] [data-tab-icon] svg { animation: tab-spin 700ms linear infinite; }
.tab-btn[data-loading="true"] [data-tab-icon] svg { color: var(--color-iris); }
[data-tab-favicon] { width:16px; height:16px; object-fit:contain; flex-shrink:0; border-radius:2px; display:block; }

.url-bar {
  position: relative;
  z-index: 50;
}
#suggestions {
  overscroll-behavior: contain;
  scrollbar-color: var(--color-bg-active) transparent;
  scrollbar-width: thin;
}
#suggestions::-webkit-scrollbar {
  width: 6px;
}
#suggestions::-webkit-scrollbar-thumb {
  border-radius: 9999px;
  background: var(--color-bg-active);
}
.url-bar input:focus {
  outline: none;
  caret-color: var(--color-text-default);
}

.tab-btn {
  transition: background-color 150ms ease, border-color 150ms ease;
}
.tab-btn [data-close] {
  border-radius: 9999px;
  background: transparent;
  color: var(--color-text-subtle);
  transition: background-color 150ms ease, color 150ms ease, opacity 150ms ease;
}
.tab-btn [data-close]:hover {
  background-color: var(--color-bg-active);
  color: var(--color-text-default);
}

.separator[data-hide="true"] {
  opacity: 0 !important;
}
.tab-btn[data-active="true"] {
  background-color: var(--color-bg-surface) !important;
  border-color: transparent !important;
}
.tab-btn[data-active="true"]:hover {
  background-color: var(--color-bg-surface) !important;
}
.tab-btn[data-active="false"] {
  background-color: transparent;
  border-color: transparent;
  color: var(--color-text-muted);
}
.tab-btn[data-active="false"]:hover {
  background-color: var(--color-bg-hover);
  border-color: transparent;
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
  prependHost(el);
}
