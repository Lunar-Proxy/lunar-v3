import { createFontMap, fontFileForSeed, FONT_FAMILY } from './fontmap';
import { appUrl } from '../build';

let buildSeed = '';
try {
  if (typeof __LUNAR_BUILD_ID__ === 'string') buildSeed = __LUNAR_BUILD_ID__;
} catch {}
const { TO_CJK, TO_LATIN } = createFontMap(buildSeed);
const FONT_FILE = appUrl(fontFileForSeed(buildSeed));

const FALLBACK_STACK = `'${FONT_FAMILY}','Inter',sans-serif`;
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
  if (SKIP.has(el.localName)) return false;
  if (el.hasAttribute('data-lucide')) return false;
  return !el.closest?.('[contenteditable],[data-no-sub]');
}

function encode(text: string): string {
  const out = new Array<string>(text.length);
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    out[i] = TO_CJK[ch] ?? ch;
  }
  return out.join('');
}

function decode(text: string): string {
  if (!CJK_RE.test(text)) return text;
  const out = new Array<string>(text.length);
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    out[i] = TO_LATIN[ch] ?? ch;
  }
  return out.join('');
}

function dress(el: Element): void {
  try {
    (el as HTMLElement).style.fontFamily = FALLBACK_STACK;
  } catch {}
}

function processLeaf(el: Element): void {
  if (!live || !rootEnabled(el)) return;
  const isField = el.localName === 'input' || el.localName === 'textarea';
  if (!isField && !visible(el)) return;
  processAttr(el, 'placeholder');
  processAttr(el, 'alt');
  if (isField) return;
  let changed = false;
  const children = el.childNodes;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (child.nodeType !== 3) continue;
    const text = child.textContent;
    if (!text || !text.trim()) continue;
    const next = encode(text);
    if (next === text) continue;
    child.textContent = next;
    changed = true;
  }
  if (changed) dress(el);
}

function processAttr(el: Element, attr: string): void {
  if (!live) return;
  try {
    const value = el.getAttribute(attr);
    if (!value || !value.trim()) return;
    const encoded = encode(value);
    if (encoded === value) return;
    el.setAttribute(attr, encoded);
    if (el.localName === 'input' || el.localName === 'textarea') {
      const root = el.getRootNode?.() as Document | ShadowRoot | undefined;
      if (root) ensurePlaceholderRule(root);
      el.setAttribute('data-subph', '');
      return;
    }
    dress(el);
  } catch {}
}

const placeholderRoots = new WeakSet<Document | ShadowRoot>();
function ensurePlaceholderRule(scope: Document | ShadowRoot = document): void {
  try {
    const target = scope === document ? document.head : scope;
    if (!target || placeholderRoots.has(scope)) return;
    placeholderRoots.add(scope);
    const style = document.createElement('style');
    style.textContent = `input[data-subph]::placeholder,textarea[data-subph]::placeholder{font-family:'${FONT_FAMILY}','Inter',sans-serif;}`;
    target.appendChild(style);
  } catch {}
}

function processElement(el: Element): void {
  processLeaf(el);
  const shadowRoot = el.shadowRoot;
  if (shadowRoot) trackRoot(shadowRoot);
}

function processTree(root: Element): void {
  if (!root || root.nodeType !== 1) return;
  processElement(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  let node: Node | null;
  while ((node = walker.nextNode())) processElement(node as Element);
}

function processRoot(root: Document | ShadowRoot): void {
  const scope: Node = root instanceof Document ? root.body || root : root;
  if (scope instanceof Element) processElement(scope);
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_ELEMENT);
  let node: Node | null;
  while ((node = walker.nextNode())) processElement(node as Element);
}

const roots = new WeakSet<Document | ShadowRoot>();
const observed = new WeakSet<Document | ShadowRoot>();
const encodedRoots = new WeakSet<Document | ShadowRoot>();
const lateRoots = new Set<Document | ShadowRoot>();
let documentEnabled = true;
let live = false;

function rootEnabled(node: Node | null): boolean {
  try {
    const root = node?.getRootNode?.() ?? null;
    if (!root) return false;
    if (root === document) return documentEnabled;
    return encodedRoots.has(root as Document | ShadowRoot);
  } catch {
    return false;
  }
}

function trackRoot(root: Document | ShadowRoot, encode = true): void {
  if (encode) encodedRoots.add(root);
  if (roots.has(root)) return;
  roots.add(root);
  if (live) processRoot(root);
  else lateRoots.add(root);
  observeRoot(root);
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
      if (mutation.type === 'attributes') {
        const target = mutation.target;
        if (target.nodeType === 1 && mutation.attributeName) {
          processAttr(target as Element, mutation.attributeName);
        }
        continue;
      }
      if (mutation.type === 'characterData') {
        const parent = mutation.target.parentElement;
        if (parent) {
          const tag = parent.localName;
          if (tag !== 'input' && tag !== 'textarea' && !parent.hasAttribute('contenteditable')) {
            processLeaf(parent);
          }
        }
        continue;
      }
      const added = mutation.addedNodes;
      for (let i = 0; i < added.length; i++) {
        const node = added[i];
        if (node.nodeType === 1) {
          if (seen.has(node)) continue;
          seen.add(node);
          processTree(node as Element);
        } else if (node.nodeType === 3 && mutation.target instanceof Element) {
          processLeaf(mutation.target);
        }
      }
    }
  });
  const scope: any = root instanceof Document ? root.documentElement || root : root;
  observer.observe(scope, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['placeholder', 'alt'],
  });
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
        (name === 'placeholder' || name === 'alt') &&
        rootEnabled(this)
      ) {
        const next = encode(value);
        if (next !== value) {
          value = next;
          if (this.localName === 'input' || this.localName === 'textarea') {
            const root = this.getRootNode?.() as Document | ShadowRoot | undefined;
            if (root) ensurePlaceholderRule(root);
            origSetAttr.call(this, 'data-subph', '');
          }
        }
      }
      return origSetAttr.call(this, name, value);
    };
  } catch {}
}

function boot(): void {
  let landing = false;
  try {
    const p = location.pathname;
    landing = p === '/' || p === '/index.html';
  } catch {}
  trapDOM();
  const style = document.createElement('style');
  style.textContent = `@font-face{font-family:'${FONT_FAMILY}';font-style:normal;font-weight:400;font-display:block;src:url('${FONT_FILE}') format('woff2');}`;
  document.head.appendChild(style);
  live = true;
  if (!landing) trackRoot(document);
  else documentEnabled = false;
  for (const root of lateRoots) trackRoot(root);
  lateRoots.clear();
  interceptCopy();
}

if (typeof document !== 'undefined') {
  const start = () => {
    try {
      boot();
    } catch {}
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
}

export { encode as subEncode, decode as subDecode };
