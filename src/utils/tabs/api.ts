import type { Tabs } from './types';
import { currentId } from './state';
import { host } from '../ui/shadow';
import { focusTab, addTab, removeTab } from './components';

function makeApi(bar: HTMLElement): Tabs {
  return {
    newTab: (url?) => addTab(bar, url),
    init: () => {},
    getActiveId: () => currentId(),
    setActiveId: id => {
      if (id !== null) focusTab(bar, id);
    },
  };
}

function listen(bar: HTMLElement): Tabs {
  bar.addEventListener('click', (e: MouseEvent) => {
    const target = e.target as Element;
    const closeEl = target.closest<HTMLElement>('[data-close]');
    if (closeEl) {
      const b = closeEl.closest<HTMLButtonElement>('button[data-id]');
      if (b) removeTab(bar, Number(b.dataset.id));
      return;
    }
    const b = target.closest<HTMLButtonElement>('button[data-id]');
    if (b) focusTab(bar, Number(b.dataset.id));
  });
  bar.addEventListener('auxclick', (e: MouseEvent) => {
    if (e.button !== 1) return;
    const b = (e.target as Element | null)?.closest<HTMLButtonElement>('button[data-id]');
    if (!b) return;
    e.preventDefault();
    removeTab(bar, Number(b.dataset.id));
  });
  bar.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key !== ' ') return;
    const b = (e.target as Element | null)?.closest<HTMLButtonElement>('button[data-id]');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    const id = Number(b.dataset.id);
    if (id !== currentId()) focusTab(bar, id);
  });
  return makeApi(bar);
}

function init(): Tabs | null {
  const bar = host.querySelector('.tabs');
  if (!(bar instanceof HTMLElement)) return null;
  if (bar.querySelector('button[data-id]')) return makeApi(bar);
  const inst = listen(bar);
  addTab(bar);
  return inst;
}

let instance: Tabs | null = null;

export const tabs: Tabs = {
  newTab: (url?) => (instance ??= init())?.newTab(url),
  init: () => {
    instance = init();
  },
  getActiveId: () => {
    instance ??= init();
    return currentId();
  },
  setActiveId: id => {
    if (id !== null) (instance ??= init())?.setActiveId(id);
  },
};
