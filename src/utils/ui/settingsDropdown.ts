import { replaceIcons } from './icons';

const refreshers = new WeakMap<HTMLSelectElement, () => void>();
const closers = new WeakMap<HTMLElement, () => void>();

function requireDirectControlClick(label: HTMLLabelElement): void {
  const onPointer = (event: Event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('input, select, textarea, button, .settings-switch > i')) return;
    event.preventDefault();
  };
  label.addEventListener('mousedown', onPointer);
  label.addEventListener('click', onPointer);
}

function decorate(select: HTMLSelectElement): void {
  if (refreshers.has(select)) return;
  const label = select.closest<HTMLElement>('.settings-field');
  if (!label) return;

  const name = label.querySelector<HTMLElement>(':scope > span');
  if (name && !name.id) name.id = `settings-label-${Math.random().toString(36).slice(2)}`;

  const wrapper = document.createElement('div');
  wrapper.className = 'settings-dropdown';
  select.before(wrapper);

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'settings-dropdown-trigger';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  if (name?.id) trigger.setAttribute('aria-labelledby', name.id);

  const value = document.createElement('span');
  value.className = 'settings-dropdown-value';
  const chevron = document.createElement('i');
  chevron.className = 'settings-dropdown-chevron';
  chevron.dataset.lucide = 'chevron-down';
  chevron.setAttribute('aria-hidden', 'true');
  trigger.append(value, chevron);
  replaceIcons(trigger);

  const menu = document.createElement('div');
  menu.className = 'settings-dropdown-menu';
  menu.setAttribute('role', 'listbox');
  if (name?.id) menu.setAttribute('aria-label', name.textContent?.trim() ?? 'Options');
  menu.hidden = true;
  wrapper.append(trigger, menu);

  select.hidden = true;
  select.setAttribute('aria-hidden', 'true');
  select.tabIndex = -1;

  const options = () => [...menu.querySelectorAll<HTMLButtonElement>('[role="option"]')];
  const sync = () => {
    const selected = select.selectedOptions[0];
    value.textContent = selected?.textContent?.trim() || 'Choose…';
    trigger.disabled = select.disabled;
    if (!menu.hidden) return;
    menu.replaceChildren();
    for (const option of [...select.options]) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'settings-dropdown-option';
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(option.value === select.value));
      item.disabled = option.disabled;
      item.tabIndex = -1;
      const text = document.createElement('span');
      text.textContent = option.textContent?.trim() || option.value;
      item.append(text);
      item.addEventListener('click', () => {
        select.value = option.value;
        close(true);
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      menu.append(item);
    }
    replaceIcons(menu);
  };
  const close = (restoreFocus = false) => {
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    window.removeEventListener('resize', position);
    window.removeEventListener('scroll', position, true);
    if (restoreFocus) trigger.focus();
  };
  closers.set(wrapper, () => close());
  const position = () => {
    const rect = trigger.getBoundingClientRect();
    const height = menu.offsetHeight;
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    menu.style.position = 'fixed';
    menu.style.left = `${rect.left}px`;
    menu.style.right = 'auto';
    menu.style.width = `${rect.width}px`;
    if (below >= height || below >= above) {
      menu.style.top = `${rect.bottom + 5}px`;
      menu.style.maxHeight = `${Math.max(120, below)}px`;
    } else {
      menu.style.top = `${Math.max(8, rect.top - height - 5)}px`;
      menu.style.maxHeight = `${Math.max(120, above)}px`;
    }
  };
  const open = () => {
    sync();
    if (trigger.disabled || !options().length) return;
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    const selected = options().find(option => option.getAttribute('aria-selected') === 'true');
    (selected ?? options()[0])?.focus();
  };
  const activeElement = (): Element | null => {
    const root = menu.getRootNode();
    return root instanceof ShadowRoot ? root.activeElement : document.activeElement;
  };
  const moveFocus = (direction: -1 | 1) => {
    const items = options().filter(option => !option.disabled);
    const current = items.indexOf(activeElement() as HTMLButtonElement);
    const next = current < 0 ? 0 : (current + direction + items.length) % items.length;
    items[next]?.focus();
  };

  trigger.addEventListener('click', () => {
    if (menu.hidden) open();
    else close();
  });
  trigger.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !menu.hidden) {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    open();
  });
  menu.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      moveFocus(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const items = options().filter(option => !option.disabled);
      (event.key === 'Home' ? items[0] : items.at(-1))?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      (activeElement() as HTMLButtonElement | null)?.click();
    } else if (event.key === 'Tab') {
      close(true);
    }
  });
  select.addEventListener('change', sync);
  const observer = new MutationObserver(sync);
  observer.observe(select, { childList: true, subtree: true, characterData: true });
  refreshers.set(select, sync);
  sync();
}

export function enhanceSettingsDropdowns(root: Document | ShadowRoot | HTMLElement): void {
  root
    .querySelectorAll<HTMLLabelElement>('.settings-field, .settings-switch')
    .forEach(requireDirectControlClick);
  root.querySelectorAll<HTMLSelectElement>('.settings-field select').forEach(decorate);
  root.addEventListener('click', event => {
    const target = event.target;
    if (!(target instanceof Node)) return;
    root.querySelectorAll<HTMLElement>('.settings-dropdown').forEach(dropdown => {
      if (dropdown.contains(target)) return;
      const menu = dropdown.querySelector<HTMLElement>('.settings-dropdown-menu');
      if (menu && !menu.hidden) {
        const close = closers.get(dropdown);
        if (close) close();
        else {
          menu.hidden = true;
          dropdown
            .querySelector<HTMLButtonElement>('.settings-dropdown-trigger')
            ?.setAttribute('aria-expanded', 'false');
        }
      }
    });
  });
}

export function syncSettingsDropdowns(root: ParentNode): void {
  root.querySelectorAll<HTMLSelectElement>('.settings-field select').forEach(select => {
    refreshers.get(select)?.();
  });
}
