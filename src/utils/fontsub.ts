import { createFontMap, fontFileForSeed, FONT_FAMILY } from './fontmap';

let buildSeed = '';
try {
  if (typeof __LUNAR_BUILD_ID__ === 'string') buildSeed = __LUNAR_BUILD_ID__;
} catch {}
const { TO_CJK, TO_LATIN } = createFontMap(buildSeed);
const FONT_FILE = fontFileForSeed(buildSeed);

const booted = (globalThis as any).__fontsub;
(globalThis as any).__fontsub = true;

const FALLBACK_STACK = `'${FONT_FAMILY}','Inter',sans-serif`;
(globalThis as any).fontsub = { encode, decode, family: FONT_FAMILY };
const CJK_RE = /[\u3400-\u4DBF\u4E00-\u9FFF]/;

const SKIP = new Set([
  'script',
  'style',
  'meta',
  'title',
  'link',
  'noscript',
  'code',
  'pre',
  'svg',
  'select',
  'option',
  'input',
  'textarea',
  'video',
  'audio',
]);

function visible(el: Element | null): boolean {
  if (!el || el.nodeType !== 1) return false;
  const tag = el.tagName.toLowerCase();
  if (SKIP.has(tag)) return false;
  if (el.hasAttribute('data-lucide') || el.hasAttribute('data-no-sub')) return false;
  if (el.hasAttribute('contenteditable')) return false;
  if (el.closest && (el.closest('[contenteditable]') || el.closest('[data-no-sub]'))) return false;
  return true;
}

function encode(text: string): string {
  let out = '';
  for (const ch of text) out += TO_CJK[ch] || ch;
  return out;
}

function decode(text: string): string {
  if (!CJK_RE.test(text)) return text;
  let out = '';
  for (const ch of text) out += TO_LATIN[ch] || ch;
  return out;
}

function dress(el: Element): void {
  try {
    (el as HTMLElement).style.fontFamily = FALLBACK_STACK;
  } catch {}
}

function processLeaf(el: Element): void {
  if (el.nodeType !== 1) return;
  if (!live) return;
  if (!rootEnabled(el)) return;
  const tag = el.tagName.toLowerCase();
  const isField = tag === 'input' || tag === 'textarea';
  if (!visible(el) && !isField) return;
  for (const attr of ['title', 'placeholder', 'alt']) {
    if (isField && attr === 'title') continue;
    processAttr(el, attr);
  }
  if (!isField) {
    let changed = false;
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType !== 3) continue;
      const t = child.textContent;
      if (!t || !t.trim()) continue;
      const next = encode(t);
      if (next !== t) {
        try {
          child.textContent = next;
          changed = true;
        } catch {}
      }
    }
    if (changed) dress(el);
  }
}

function processAttr(el: Element, attr: string): void {
  if (!live) return;
  try {
    const value = el.getAttribute(attr);
    if (!value || !value.trim()) return;
    const encoded = encode(value);
    if (encoded === value) return;
    el.setAttribute(attr, encoded);
    const tag = el.tagName.toLowerCase();
    const isField = tag === 'input' || tag === 'textarea';
    if (isField) {
      if (attr === 'placeholder' || attr === 'alt') {
        try {
          const root = (el.getRootNode?.() ?? document) as Document | ShadowRoot;
          ensurePlaceholderRule(root);
        } catch {}
        el.setAttribute('data-subph', '');
      }
      return;
    }
    dress(el);
  } catch {}
}

let placeholderRoots = new WeakSet<Document | ShadowRoot>();
function ensurePlaceholderRule(scope?: Document | ShadowRoot | null): void {
  try {
    const target: any = !scope || scope === document ? document.head : scope;
    if (!target || placeholderRoots.has(scope ?? document)) return;
    placeholderRoots.add(scope ?? document);
    const style = document.createElement('style');
    style.textContent = `input[data-subph]::placeholder,textarea[data-subph]::placeholder{font-family:'${FONT_FAMILY}','Inter',sans-serif;}`;
    target.appendChild(style);
  } catch {}
}

function processTree(root: Element): void {
  if (!root || root.nodeType !== 1) return;
  processLeaf(root);
  const kids = root.children;
  for (let i = 0; i < kids.length; i++) processTree(kids[i]);
}

function processExistingDOM(): void {
  for (const root of roots) processRoot(root);
  try {
    document.body.classList.add('font-sub-ready');
  } catch {}
}

function processRoot(root: Document | ShadowRoot): void {
  const scope: any = (root as Document).body || root;
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_ELEMENT);
  const batch: Element[] = [];
  let node: Node | null;
  while ((node = walker.nextNode())) batch.push(node as Element);
  for (const el of batch) processLeaf(el);
}

const roots = new Set<Document | ShadowRoot>();
const observed = new WeakSet<Document | ShadowRoot>();
const encodedRoots = new Set<Document | ShadowRoot>();
let documentEnabled = true;
let live = false;

function rootEnabled(node: Node | null): boolean {
  try {
    const root = (node as any)?.getRootNode?.() ?? null;
    if (!root) return false;
    if (root === document) return documentEnabled;
    return encodedRoots.has(root);
  } catch {
    return false;
  }
}

function trackRoot(root: Document | ShadowRoot, encode = true): void {
  const known = roots.has(root);
  if (!known) roots.add(root);
  if (encode) encodedRoots.add(root);
  try {
    processRoot(root);
  } catch {}
  try {
    observeRoot(root);
  } catch {}
}

function scanRoots(): void {
  try {
    document.querySelectorAll('*').forEach(el => {
      const sr = (el as HTMLElement).shadowRoot;
      if (sr) trackRoot(sr);
    });
  } catch {}
}

try {
  const origAttach = Element.prototype.attachShadow;
  (Element.prototype as any).attachShadow = function (init: ShadowRootInit) {
    const root = origAttach.call(this, init);
    trackRoot(root);
    return root;
  };
} catch {}

function observeRoot(root: Document | ShadowRoot): void {
  if (observed.has(root)) return;
  observed.add(root);
  const seen = new WeakSet<Node>();
  const observer = new MutationObserver(mutations => {
    for (const mutation of mutations) {
      for (const added of Array.from(mutation.addedNodes)) {
        if (added.nodeType !== 1 || seen.has(added)) continue;
        seen.add(added);
        processTree(added as Element);
      }
      if (mutation.type === 'characterData' && mutation.target.parentElement) {
        const parent = mutation.target.parentElement as HTMLElement;
        const tag = (parent.tagName || '').toLowerCase();
        if (tag !== 'input' && tag !== 'textarea' && !parent.hasAttribute('contenteditable')) {
          dress(parent);
        }
      }
      if (
        mutation.type === 'attributes' &&
        mutation.target.nodeType === 1 &&
        mutation.attributeName
      ) {
        processAttr(mutation.target as Element, mutation.attributeName);
      }
    }
  });
  const scope: any = (root as Document).body || root;
  observer.observe(scope, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['title', 'placeholder', 'alt'],
  });
}

function observe(): void {
  if (typeof MutationObserver === 'undefined') return;
  for (const root of roots) {
    try {
      observeRoot(root);
    } catch {}
  }
}

function interceptCopy(): void {
  const onCutCopy = (e: ClipboardEvent) => {
    try {
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0) return;
      const text = selection.toString();
      if (!CJK_RE.test(text)) return;
      e.preventDefault();
      e.clipboardData?.setData('text/plain', decode(text));
    } catch {}
  };
  document.addEventListener('copy', onCutCopy as EventListener);
  document.addEventListener('cut', onCutCopy as EventListener);
  try {
    const nativeWrite = navigator.clipboard?.writeText;
    if (nativeWrite) {
      (navigator.clipboard as any).writeText = async function (text: string) {
        return nativeWrite.call(this, decode(text));
      };
    }
  } catch {}
}

function trapDOM(): void {
  try {
    const textContentDesc = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
    if (textContentDesc?.set) {
      Object.defineProperty(Node.prototype, 'textContent', {
        get: textContentDesc.get,
        set(this: Node, value: unknown) {
          if (
            live &&
            typeof value === 'string' &&
            this.nodeType === 1 &&
            visible(this as Element) &&
            rootEnabled(this)
          ) {
            const next = encode(value);
            textContentDesc.set!.call(this, next);
            dress(this as Element);
            return;
          }
          textContentDesc.set!.call(this, value as never);
        },
        configurable: true,
      });
    }
  } catch {}
  try {
    const innerHTMLDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    if (innerHTMLDesc?.set) {
      Object.defineProperty(Element.prototype, 'innerHTML', {
        get: innerHTMLDesc.get,
        set(this: Element, value: unknown) {
          innerHTMLDesc.set!.call(this, value as never);
          if (live && typeof value === 'string' && rootEnabled(this))
            setTimeout(() => processTree(this), 0);
        },
        configurable: true,
      });
    }
  } catch {}
  try {
    const origAppend = Node.prototype.appendChild;
    (Node.prototype as any).appendChild = function (child: Node) {
      const result = origAppend.call(this, child);
      if (!live) return result;
      if (child?.nodeType === 1) {
        if (rootEnabled(child)) processTree(child as Element);
      } else if (child?.nodeType === 3 && visible(this as Element) && rootEnabled(this)) {
        try {
          (child as Text).textContent = encode((child as Text).textContent || '');
          dress(this as Element);
        } catch {}
      }
      return result;
    };
  } catch {}
  try {
    const origSetAttr = Element.prototype.setAttribute;
    (Element.prototype as any).setAttribute = function (name: string, value: string) {
      if (
        live &&
        typeof value === 'string' &&
        (name === 'title' || name === 'placeholder' || name === 'alt') &&
        rootEnabled(this)
      ) {
        const tag = (this.tagName || '').toLowerCase();
        const isField = tag === 'input' || tag === 'textarea';
        if (!(isField && name === 'title')) {
          const next = encode(value);
          if (next !== value) {
            value = next;
            if (isField) {
              try {
                const root = ((this as Element).getRootNode?.() ?? document) as
                  Document | ShadowRoot;
                ensurePlaceholderRule(root);
              } catch {}
              try {
                origSetAttr.call(this, 'data-subph', '');
              } catch {}
            }
          }
        }
      }
      return origSetAttr.call(this, name, value);
    };
  } catch {}
}

async function boot(): Promise<void> {
  let landing = false;
  try {
    const p = location.pathname;
    landing = p === '/' || p === '/index.html';
  } catch {}
  trapDOM();
  const style = document.createElement('style');
  style.textContent = `@font-face{font-family:'${FONT_FAMILY}';font-style:normal;font-weight:400;font-display:swap;src:url('${FONT_FILE}') format('woff2');}`;
  document.head.appendChild(style);
  const fontReady = async (): Promise<boolean> => {
    try {
      const fonts = (document as any).fonts;
      if (!fonts?.load) return true;
      await Promise.race([
        (async () => {
          await fonts.load(`16px ${FONT_FAMILY}`);
          try {
            await fonts.ready;
          } catch {}
          await new Promise(r => setTimeout(r, 80));
        })(),
        new Promise(r => setTimeout(r, 4000)),
      ]);
      return !!fonts.check?.(`16px ${FONT_FAMILY}`);
    } catch {
      return false;
    }
  };
  let ready = false;
  for (const delay of [0, 3000, 8000]) {
    if (delay) await new Promise(r => setTimeout(r, delay));
    if (await fontReady()) {
      ready = true;
      break;
    }
  }
  if (!ready) return;
  live = true;
  if (!landing) trackRoot(document);
  else documentEnabled = false;
  scanRoots();
  observe();
  interceptCopy();
  try {
    processExistingDOM();
  } catch {}
  const rerun = () => {
    try {
      scanRoots();
      processExistingDOM();
    } catch {}
  };
  document.addEventListener('astro:page-load', rerun);
  document.addEventListener('astro:after-swap', rerun);
  window.addEventListener('load', () => setTimeout(rerun, 300));
  setTimeout(scanRoots, 1500);
}

if (!booted && typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => boot().catch(() => {}));
  } else {
    boot().catch(() => {});
  }
}

export { encode as subEncode, decode as subDecode };
