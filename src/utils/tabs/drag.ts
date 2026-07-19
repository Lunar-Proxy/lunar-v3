import { focusTab } from './components';

function ensureSeparators(bar: HTMLElement) {
  bar.querySelectorAll('.separator').forEach(el => el.remove());
  const buttons = bar.querySelectorAll<HTMLButtonElement>('button[data-id]');
  for (let i = 1; i < buttons.length; i++) {
    const sep = document.createElement('div');
    sep.className = 'separator';
    sep.style.cssText =
      'width:1px;height:18px;flex-shrink:0;margin:0 8px;background:rgba(166,173,200,0.3);pointer-events:none;transition:opacity 140ms ease;align-self:center;';
    bar.insertBefore(sep, buttons[i]);
  }
}

export function enableTabDrag(bar: HTMLElement) {
  let dragState: {
    button: HTMLButtonElement;
    ghost: HTMLElement;
    offsetX: number;
    startX: number;
    startY: number;
  } | null = null;

  let indicator: HTMLElement | null = null;
  let scrollInterval: number | null = null;

  function dropIndicator(x: number) {
    indicator?.remove();
    indicator = null;

    const buttons = bar.querySelectorAll<HTMLButtonElement>('button[data-id]');
    const barRect = bar.getBoundingClientRect();
    let leftPos: number | null = null;

    for (let i = 0; i < buttons.length; i++) {
      if (buttons[i] === dragState?.button) continue;
      const r = buttons[i].getBoundingClientRect();
      if (x < r.left + r.width / 2) {
        leftPos = r.left - barRect.left;
        break;
      }
    }

    if (leftPos === null) {
      const last = buttons[buttons.length - 1];
      if (!last || last === dragState?.button) return;
      leftPos = last.getBoundingClientRect().right - barRect.left;
    }

    indicator = document.createElement('div');
    indicator.style.cssText = [
      'position:absolute',
      `left:${Math.max(0, leftPos - 1.5)}px`,
      'top:50%',
      'width:3px',
      'height:28px',
      'background:var(--color-text-muted)',
      'border-radius:2px',
      'pointer-events:none',
      'z-index:100',
      'transform:translateY(-50%)',
    ].join(';');
    bar.appendChild(indicator);
  }

  function edgeScroll(clientX: number) {
    const barRect = bar.getBoundingClientRect();
    const edgeSize = 40;

    if (scrollInterval) {
      clearInterval(scrollInterval);
      scrollInterval = null;
    }

    if (clientX < barRect.left + edgeSize) {
      scrollInterval = window.setInterval(() => {
        bar.scrollLeft -= 8;
      }, 16);
    } else if (clientX > barRect.right - edgeSize) {
      scrollInterval = window.setInterval(() => {
        bar.scrollLeft += 8;
      }, 16);
    }
  }

  function cleanup() {
    if (scrollInterval) {
      clearInterval(scrollInterval);
      scrollInterval = null;
    }
    indicator?.remove();
    indicator = null;
    if (dragState) {
      if (dragState.ghost) dragState.ghost.remove();
      dragState.button.style.opacity = '';
      dragState = null;
    }
  }

  bar.addEventListener('mousedown', (e: MouseEvent) => {
    const target = e.target as Element;
    if (target.closest('[data-close]') || e.button !== 0) return;

    const btn = target.closest<HTMLButtonElement>('button[data-id]');
    if (!btn) return;

    dragState = {
      button: btn,
      ghost: null as any,
      offsetX: 0,
      startX: e.clientX,
      startY: e.clientY,
    };
  });

  document.addEventListener('mousemove', (e: MouseEvent) => {
    if (!dragState || dragState.ghost) {
      if (dragState?.ghost) {
        dragState.ghost.style.left = e.clientX - dragState.offsetX + 'px';
        dropIndicator(e.clientX);
        edgeScroll(e.clientX);
      }
      return;
    }

    const dx = Math.abs(e.clientX - dragState.startX);
    const dy = Math.abs(e.clientY - dragState.startY);
    if (dx < 5 && dy < 5) return;

    const btn = dragState.button;
    const rect = btn.getBoundingClientRect();

    const ghost = btn.cloneNode(true) as HTMLElement;
    ghost.style.cssText = [
      'position:fixed',
      `left:${rect.left}px`,
      `top:${rect.top}px`,
      `width:${rect.width}px`,
      `height:${rect.height}px`,
      'pointer-events:none',
      'z-index:1000',
      'opacity:0.85',
      'transform:scale(1.05)',
      'box-shadow:0 8px 24px rgba(0,0,0,0.4),0 0 0 1px var(--color-bg-hover)',
      'border-radius:6px',
    ].join(';');
    document.body.appendChild(ghost);
    dragState.ghost = ghost;
    dragState.offsetX = e.clientX - rect.left;
    btn.style.opacity = '0.35';

    dropIndicator(e.clientX);
    edgeScroll(e.clientX);
  });

  document.addEventListener('mouseup', (e: MouseEvent) => {
    if (!dragState) return;
    const btn = dragState.button;
    const x = e.clientX;

    if (!dragState.ghost) {
      cleanup();
      return;
    }

    const allButtons = Array.from(bar.querySelectorAll<HTMLButtonElement>('button[data-id]'));
    let insertBeforeTarget: HTMLButtonElement | null = null;
    for (const b of allButtons) {
      if (b === btn) continue;
      const r = b.getBoundingClientRect();
      if (x < r.left + r.width / 2) {
        insertBeforeTarget = b;
        break;
      }
    }

    cleanup();

    if (!insertBeforeTarget) {
      const last = allButtons[allButtons.length - 1];
      if (last === btn) return;
      bar.appendChild(btn);
    } else {
      const prev = insertBeforeTarget.previousElementSibling;
      if (
        prev === btn ||
        (prev?.classList.contains('separator') && prev.previousElementSibling === btn)
      )
        return;
      bar.insertBefore(btn, insertBeforeTarget);
    }

    ensureSeparators(bar);
    focusTab(bar, Number(btn.dataset.id));
  });
}
