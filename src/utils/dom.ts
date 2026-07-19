import { icons as lucideIcons } from 'lucide';

// fuck you GG
const orig = Event.prototype.stopImmediatePropagation;

Event.prototype.stopImmediatePropagation = function (this: Event, ...args: unknown[]) {
  if (this.type === 'beforeunload') return;
  return orig.apply(this, args as []);
};


const shadow = document.body.attachShadow({ mode: 'open' });
(window as any).shadow = shadow;
(window as any).replaceIcons = replaceIcons;

const style = document.createElement('style');
shadow.appendChild(style);

const app = document.createElement('div');
app.style.cssText = 'position:fixed;inset:0;z-index:10;overflow:auto;';
shadow.appendChild(app);

function collectCSS(): string {
  const parts: string[] = [];
  for (const sheet of document.styleSheets) {
    try {
      const rules = sheet.cssRules;
      for (let i = 0; i < rules.length; i++) {
        const rule = rules[i];
        if (!(rule instanceof CSSImportRule)) parts.push(rule.cssText);
      }
    } catch {}
  }
  return parts.join('\n');
}

export function replaceIcons(scope: ParentNode = app) {
  const els = scope.querySelectorAll('[data-lucide]');
  if (!els.length) return;

  const frag = document.createDocumentFragment();
  const swaps: { placeholder: Comment; parent: Node; ref: Node | null }[] = [];

  els.forEach(el => {
    const name = el.getAttribute('data-lucide');
    if (!name) return;
    const key = name.replace(/(^|[-])(\w)/g, (_, b, c) => c.toUpperCase());
    const iconData = (lucideIcons as Record<string, any>)[key];
    if (!iconData) return;

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    svg.setAttribute('width', '24');
    svg.setAttribute('height', '24');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('data-lucide', name);

    for (const attr of el.getAttributeNames()) {
      if (attr !== 'data-lucide') svg.setAttribute(attr, el.getAttribute(attr)!);
    }

    for (const [tag, attrs] of iconData) {
      const child = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const k in attrs) child.setAttribute(k, attrs[k]);
      svg.appendChild(child);
    }

    const placeholder = new Comment();
    const parent = el.parentNode!;
    const ref = el.nextSibling;
    parent.insertBefore(placeholder, el);
    parent.removeChild(el);
    swaps.push({ placeholder, parent, ref });
    frag.appendChild(svg);
  });

  for (const { placeholder, parent, ref } of swaps) {
    const svg = frag.firstChild;
    if (!svg) break;
    frag.removeChild(svg);
    parent.insertBefore(svg, ref ?? null);
    placeholder.remove();
  }
}

function makeScript(el: HTMLScriptElement): HTMLScriptElement {
  const script = document.createElement('script');
  if (el.type) script.type = el.type;
  if (el.src) script.src = el.src;
  else script.textContent = el.textContent;
  return script;
}

fetch('/browser')
  .then(r => r.text())
  .then(async html => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const remoteScripts: HTMLScriptElement[] = [];
    const inlineScripts: HTMLScriptElement[] = [];
    const cssParts: string[] = [collectCSS()];

    for (const s of doc.head.querySelectorAll('style')) {
      if (s.textContent) cssParts.push(s.textContent);
    }

    style.textContent = cssParts.join('\n');

    for (const link of doc.head.querySelectorAll('link[rel="stylesheet"]')) {
      const l = document.createElement('link');
      l.rel = 'stylesheet';
      l.href = link.getAttribute('href') || '';
      style.after(l);
    }

    for (const node of Array.from(doc.head.children)) {
      if (node.tagName === 'SCRIPT') {
        const s = makeScript(node as HTMLScriptElement);
        (s.src ? remoteScripts : inlineScripts).push(s);
      }
    }

    const bodyFrag = document.createDocumentFragment();
    for (const node of Array.from(doc.body.childNodes)) {
      if (node.nodeType === Node.TEXT_NODE) continue;
      const el = node as HTMLElement;
      if (el.tagName === 'SCRIPT') {
        const s = makeScript(el as HTMLScriptElement);
        (s.src ? remoteScripts : inlineScripts).push(s);
      } else if (el.tagName !== 'META' && el.tagName !== 'LINK' && el.tagName !== 'TITLE') {
        bodyFrag.appendChild(document.importNode(node, true));
      }
    }
    app.appendChild(bodyFrag);

    for (const script of inlineScripts) {
      app.appendChild(script);
    }

    await Promise.all(
      remoteScripts.map(
        script =>
          new Promise<void>(resolve => {
            script.async = false;
            script.onload = () => resolve();
            script.onerror = () => resolve();
            app.appendChild(script);
          }),
      ),
    );

    replaceIcons();
  });
