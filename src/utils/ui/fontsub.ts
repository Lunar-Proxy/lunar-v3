import { createFontMap, fontFileForSeed, fontFamilyForSeed } from './fontmap';
import { appBasePath, appUrl } from '../build';

let buildSeed = '';
try {
  if (typeof __LUNAR_BUILD_ID__ === 'string') buildSeed = __LUNAR_BUILD_ID__;
} catch {}
const { TO_SUB, TO_ORIG } = createFontMap(buildSeed);
const FONT_FILE = appUrl(fontFileForSeed(buildSeed));
const FONT_FACE = fontFamilyForSeed(buildSeed);

const FALLBACK_STACK = `'${FONT_FACE}','Inter',sans-serif`;
export const SUB_FONT_FAMILY = FONT_FACE;
export const SUB_FONT_STACK = FALLBACK_STACK;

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

const SKIP_SELECTOR = Array.from(SKIP).join(',');
const BLOCK_SELECTOR = `[contenteditable],[data-no-sub],${SKIP_SELECTOR}`;
const SKIP_CONTAINERS = new Set(
  Array.from(SKIP).filter(name => name !== 'input' && name !== 'textarea'),
);
const SKIP_CONTAINER_SELECTOR = Array.from(SKIP_CONTAINERS).join(',');

function visible(el: Element | null): boolean {
  if (!el || el.nodeType !== 1) return false;
  if (SKIP.has(el.localName)) return false;
  if (el.hasAttribute('data-lucide')) return false;
  return !el.closest?.(BLOCK_SELECTOR);
}

function inSkippedSubtree(el: Element): boolean {
  return !!el.closest?.(SKIP_CONTAINER_SELECTOR);
}

function encode(text: string): string {
  const out = new Array<string>(text.length);
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    out[i] = TO_SUB[ch] ?? ch;
  }
  return out.join('');
}

function decode(text: string): string {
  const out = new Array<string>(text.length);
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    out[i] = TO_ORIG[ch] ?? ch;
  }
  return out.join('');
}

const intendedTransforms = new WeakMap<Element, string>();
const transformCache = new WeakMap<Element, string>();

function effectiveTransform(el: Element): string {
  const cached = transformCache.get(el);
  if (cached !== undefined) return cached;
  let value = 'none';
  try {
    value = getComputedStyle(el).textTransform || 'none';
  } catch {}
  if (el.isConnected) transformCache.set(el, value);
  return value;
}

function shapeText(el: Element, text: string): string {
  const transform = intendedTransforms.get(el) ?? effectiveTransform(el);
  if (transform === 'uppercase') return text.toUpperCase();
  if (transform === 'lowercase') return text.toLowerCase();
  return text;
}

function dress(el: Element): void {
  try {
    const transform = intendedTransforms.get(el) ?? effectiveTransform(el);
    if (transform && transform !== 'none') intendedTransforms.set(el, transform);
    (el as HTMLElement).style.fontFamily = FALLBACK_STACK;
    if (transform && transform !== 'none') (el as HTMLElement).style.textTransform = 'none';
  } catch {}
}

function processLeaf(el: Element): void {
  if (!live || !rootEnabled(el)) return;
  const isField = el.localName === 'input' || el.localName === 'textarea';
  if (!isField && !visible(el)) return;
  processAttr(el, 'placeholder');
  processAttr(el, 'alt');
  if (isField) return;
  const preEncoded = !!el.closest?.('[data-sub-encoded]');
  let changed = false;
  const children = el.childNodes;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (child.nodeType !== 3) continue;
    if (encodedNodes.has(child)) continue;
    const text = child.textContent;
    if (!text || !text.trim()) continue;
    if (preEncoded) {
      encodedNodes.add(child);
      encodedText.set(child, text);
      changed = true;
      continue;
    }
    if (alreadyEncoded(text)) {
      encodedNodes.add(child);
      encodedText.set(child, text);
      changed = true;
      continue;
    }
    const next = encode(shapeText(el, text));
    if (next === text) continue;
    markEncoded(next, text);
    child.textContent = next;
    encodedNodes.add(child);
    encodedText.set(child, next);
    changed = true;
  }
  if (changed) dress(el);
}

function processAttr(el: Element, attr: string): void {
  if (!live) return;
  try {
    const value = el.getAttribute(attr);
    if (!value || !value.trim()) return;
    if (encodedAttrs.get(el)?.get(attr) === value) return;
    if (el.closest?.('[data-sub-encoded]')) {
      const seenAttrs = encodedAttrs.get(el) ?? new Map<string, string>();
      seenAttrs.set(attr, value);
      encodedAttrs.set(el, seenAttrs);
      return;
    }
    const encoded = encode(value);
    if (encoded === value) return;
    markEncoded(encoded, value);
    const seenAttrs = encodedAttrs.get(el) ?? new Map<string, string>();
    seenAttrs.set(attr, encoded);
    encodedAttrs.set(el, seenAttrs);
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
    style.textContent = `input[data-subph]::placeholder,textarea[data-subph]::placeholder{font-family:'${FONT_FACE}','Inter',sans-serif;}`;
    target.appendChild(style);
  } catch {}
}

function processElement(el: Element): void {
  processLeaf(el);
  const shadowRoot = el.shadowRoot;
  if (shadowRoot) trackRoot(shadowRoot);
}

function processTree(root: Element): void {
  if (!live || !root || root.nodeType !== 1) return;
  if (inSkippedSubtree(root)) return;
  processElement(root);
  walkElements(root, processElement);
}

const walkerFilter = {
  acceptNode(node: Node): number {
    const name = (node as Element).localName;
    if (name === 'input' || name === 'textarea') return NodeFilter.FILTER_ACCEPT;
    return SKIP.has(name) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
  },
};

function walkElements(scope: Node, visit: (element: Element) => void): void {
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_ELEMENT, walkerFilter);
  let node: Node | null;
  while ((node = walker.nextNode())) visit(node as Element);
}

function processRoot(root: Document | ShadowRoot): void {
  const scope: Node = root instanceof Document ? root.body || root : root;
  if (scope instanceof Element) processElement(scope);
  walkElements(scope, processElement);
}

const roots = new WeakSet<Document | ShadowRoot>();
const observed = new WeakSet<Document | ShadowRoot>();
const encodedRoots = new WeakSet<Document | ShadowRoot>();
const selectionRoots: Array<Document | ShadowRoot> = [];
const lateRoots = new Set<Document | ShadowRoot>();
let documentEnabled = true;
let live = false;
const encodedNodes = new WeakSet<Node>();
const encodedText = new WeakMap<Node, string>();
const encodedAttrs = new WeakMap<Element, Map<string, string>>();
const encodedValues = new Set<string>();
const encodedIndex = new Map<string, string>();
const ENCODED_LIMIT = 512;
const markEncoded = (value: string, original?: string): void => {
  if (!value) return;
  encodedValues.add(value);
  const trimmed = value.trim();
  if (trimmed && trimmed !== value) encodedValues.add(trimmed);
  while (encodedValues.size > ENCODED_LIMIT) {
    const oldest = encodedValues.values().next().value;
    if (oldest === undefined) break;
    encodedValues.delete(oldest);
  }
  if (original && original !== value) {
    encodedIndex.delete(value);
    encodedIndex.set(value, original);
    while (encodedIndex.size > ENCODED_LIMIT) {
      const oldest = encodedIndex.keys().next().value;
      if (oldest === undefined) break;
      encodedIndex.delete(oldest);
    }
  }
};
const alreadyEncoded = (value: string): boolean => encodedValues.has(value);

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

function pruneSelectionRoots(): void {
  for (let i = selectionRoots.length - 1; i >= 0; i--) {
    const entry = selectionRoots[i];
    if (entry instanceof ShadowRoot && !entry.host.isConnected) selectionRoots.splice(i, 1);
  }
}

function trackRoot(root: Document | ShadowRoot, encode = true): void {
  if (encode) encodedRoots.add(root);
  if (encode) {
    pruneSelectionRoots();
    if (!selectionRoots.includes(root)) selectionRoots.push(root);
  }
  if (roots.has(root)) return;
  roots.add(root);
  if (root instanceof ShadowRoot) {
    root.addEventListener('copy', onCutCopy as EventListener, true);
    root.addEventListener('cut', onCutCopy as EventListener, true);
    root.addEventListener('paste', onPaste as EventListener, true);
  }
  if (live) processRoot(root);
  else lateRoots.add(root);
  observeRoot(root);
}

try {
  const origAttach = Element.prototype.attachShadow;
  (Element.prototype as any).attachShadow = new Proxy(origAttach, {
    apply(target, thisArg, args) {
      const root = Reflect.apply(target, thisArg, args);
      trackRoot(root);
      return root;
    },
  });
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
          const name = mutation.attributeName;
          if (name === 'placeholder' || name === 'alt') processAttr(target as Element, name);
        }
        continue;
      }
      if (mutation.type === 'characterData') {
        const node = mutation.target;
        if (encodedText.get(node) === node.nodeValue) continue;
        const parent = node.parentElement;
        if (parent) {
          const tag = parent.localName;
          if (tag !== 'input' && tag !== 'textarea' && !parent.hasAttribute('contenteditable')) {
            encodedNodes.delete(node);
            encodedText.delete(node);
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

type SelectionInfo = { text: string; encoded: boolean; selection: Selection };

function selectionEligible(selection: Selection): boolean {
  if (!selection.rangeCount) return false;
  let sawAlphaNumeric = false;
  for (let i = 0; i < selection.rangeCount; i++) {
    const range = selection.getRangeAt(i);
    const root = range.commonAncestorContainer;
    if (root.nodeType === 3) {
      if (range.intersectsNode(root)) {
        const text = root.nodeValue ?? '';
        if (/[A-Za-z0-9]/.test(text)) {
          if (!encodedNodes.has(root)) return false;
          const parent = root.parentElement;
          if (parent?.closest(SKIP_SELECTOR)) return false;
          if (parent?.closest('[contenteditable],[data-no-sub]')) return false;
          sawAlphaNumeric = true;
        }
      }
      continue;
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      if (!range.intersectsNode(node)) continue;
      const text = node.nodeValue ?? '';
      if (!/[A-Za-z0-9]/.test(text)) continue;
      if (!encodedNodes.has(node)) return false;
      const parent = node.parentElement;
      if (parent?.closest(SKIP_SELECTOR)) return false;
      if (parent?.closest('[contenteditable],[data-no-sub]')) return false;
      sawAlphaNumeric = true;
    }
  }
  return sawAlphaNumeric;
}

function selectedText(): SelectionInfo | null {
  let best: SelectionInfo | null = null;
  pruneSelectionRoots();

  const consider = (selection: Selection | null | undefined) => {
    try {
      if (!selection) return;
      const text = selection.toString() ?? '';
      if (!text) return;
      const anchor = selection.anchorNode;
      if (!anchor || !rootEnabled(anchor)) return;
      const encoded = selectionEligible(selection);
      if (!best || text.length > best.text.length) best = { text, encoded, selection };
    } catch {}
  };

  consider(window.getSelection());
  for (const root of selectionRoots) {
    const getter = (root as unknown as { getSelection?: () => Selection | null }).getSelection;
    if (typeof getter !== 'function') continue;
    try {
      consider(getter.call(root));
    } catch {}
  }
  return best;
}

function decodeKnown(text: string): string {
  if (!text || !encodedIndex.size) return text;
  return encodedIndex.get(text) ?? text;
}

const onCutCopy = (e: ClipboardEvent) => {
  try {
    const selected = selectedText();
    if (!selected || !selected.encoded) return;
    const decoded = decode(selected.text);
    if (decoded === selected.text) return;
    e.preventDefault();
    e.clipboardData?.setData('text/plain', decoded);
    if (e.type === 'cut') {
      try {
        selected.selection.deleteFromDocument();
      } catch {}
    }
  } catch {}
};

const insertText = (text: string) => {
  const exec = (document as any).execCommand as
    ((command: string, showUI?: boolean, value?: string) => boolean) | undefined;
  exec?.call(document, 'insertText', false, text);
};

const onPaste = (e: ClipboardEvent) => {
  try {
    const text = e.clipboardData?.getData('text/plain') ?? '';
    if (!text) return;
    const decoded = decodeKnown(text);
    if (decoded === text) return;
    const target = e.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
      e.preventDefault();
      const start = target.selectionStart ?? target.value.length;
      const end = target.selectionEnd ?? start;
      target.setRangeText(decoded, start, end, 'end');
      target.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (target instanceof HTMLElement && target.isContentEditable) {
      e.preventDefault();
      insertText(decoded);
    }
  } catch {}
};

function interceptCopy(): void {
  document.addEventListener('copy', onCutCopy as EventListener, true);
  document.addEventListener('cut', onCutCopy as EventListener, true);
  document.addEventListener('paste', onPaste as EventListener, true);
  try {
    const clipboard = navigator.clipboard;
    const nativeWriteText = clipboard?.writeText;
    if (nativeWriteText) {
      clipboard.writeText = async function (text: string) {
        return nativeWriteText.call(this, alreadyEncoded(text) ? decode(text) : text);
      };
    }
    const nativeWrite = clipboard?.write;
    if (nativeWrite && typeof ClipboardItem !== 'undefined') {
      clipboard.write = async function (items: ClipboardItem[]) {
        const decoded = await Promise.all(
          items.map(async item => {
            if (!item.types.includes('text/plain')) return item;
            const data: Record<string, Blob> = {};
            for (const type of item.types) {
              const blob = await item.getType(type);
              const text = type === 'text/plain' ? await blob.text() : '';
              data[type] =
                type === 'text/plain' && alreadyEncoded(text)
                  ? new Blob([decode(text)], { type })
                  : blob;
            }
            return new ClipboardItem(data);
          }),
        );
        return nativeWrite.call(this, decoded);
      };
    }
  } catch {}
}

const pendingTrees = new Set<Element>();
let treesScheduled = false;

function scheduleTree(root: Element): void {
  pendingTrees.add(root);
  if (treesScheduled) return;
  treesScheduled = true;
  queueMicrotask(() => {
    treesScheduled = false;
    const batch = new Set(pendingTrees);
    pendingTrees.clear();
    if (!live) return;
    for (const element of batch) {
      if (!element.isConnected) continue;
      let covered = false;
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        if (batch.has(parent)) {
          covered = true;
          break;
        }
      }
      if (!covered) processTree(element);
    }
  });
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
            const next = alreadyEncoded(value) ? value : encode(shapeText(this as Element, value));
            markEncoded(next, value);
            textContentDesc.set!.call(this, next);
            for (let index = 0; index < this.childNodes.length; index++)
              encodedNodes.add(this.childNodes[index]);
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
          if (live && typeof value === 'string' && rootEnabled(this)) scheduleTree(this);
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
        if (rootEnabled(child)) scheduleTree(child as Element);
      } else if (child?.nodeType === 3 && visible(this as Element) && rootEnabled(this)) {
        try {
          const raw = (child as Text).textContent || '';
          const next = alreadyEncoded(raw) ? raw : encode(shapeText(this as Element, raw));
          markEncoded(next, raw);
          (child as Text).textContent = next;
          encodedNodes.add(child);
          dress(this as Element);
        } catch {}
      }
      return result;
    };
  } catch {}
  try {
    const origSetAttr = Element.prototype.setAttribute;
    (Element.prototype as any).setAttribute = new Proxy(origSetAttr, {
      apply(target, thisArg: Element, args: [string, string]) {
        let [name, value] = args;
        if (
          live &&
          typeof value === 'string' &&
          (name === 'placeholder' || name === 'alt') &&
          encodedAttrs.get(thisArg)?.get(name) !== value &&
          rootEnabled(thisArg)
        ) {
          const next = encode(value);
          if (next !== value) {
            value = next;
            const trapAttrs = encodedAttrs.get(thisArg) ?? new Map<string, string>();
            trapAttrs.set(name, value);
            encodedAttrs.set(thisArg, trapAttrs);
            if (thisArg.localName === 'input' || thisArg.localName === 'textarea') {
              const root = thisArg.getRootNode?.() as Document | ShadowRoot | undefined;
              if (root) ensurePlaceholderRule(root);
              origSetAttr.call(thisArg, 'data-subph', '');
            }
          }
        }
        return Reflect.apply(target, thisArg, [name, value]);
      },
    });
  } catch {}
}

function disableSubstitution(): void {
  live = false;
  pruneSelectionRoots();
  const scopes: Array<Document | ShadowRoot> = [document, ...selectionRoots];
  for (const root of scopes) {
    const scope = (root instanceof Document ? (root.body ?? root) : root) as ParentNode;
    try {
      scope.querySelectorAll<HTMLElement>('[style*="txtd"]').forEach(el => {
        el.style.fontFamily = '';
        if (intendedTransforms.has(el)) el.style.textTransform = '';
      });
    } catch {}
    try {
      const walker = document.createTreeWalker(scope as Node, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const text = node.textContent ?? '';
        if (encodedNodes.has(node)) {
          const decoded = decode(text);
          if (decoded !== text) node.textContent = decoded;
          continue;
        }
        const original = encodedIndex.get(text);
        if (original !== undefined) node.textContent = original;
      }
    } catch {}
    try {
      scope
        .querySelectorAll<HTMLElement>('input[placeholder],textarea[placeholder],[alt]')
        .forEach(el => {
          const attrs = encodedAttrs.get(el);
          if (!attrs) return;
          for (const attr of attrs.keys()) {
            const value = el.getAttribute(attr);
            if (value == null) continue;
            const decoded = decode(value);
            if (decoded !== value) el.setAttribute(attr, decoded);
          }
          el.removeAttribute('data-subph');
        });
    } catch {}
  }
  encodedIndex.clear();
  encodedValues.clear();
}

function isLandingPath(): boolean {
  try {
    const base = appBasePath();
    const pathname = location.pathname;
    if (pathname === base) return true;
    const relative = pathname.startsWith(base) ? `/${pathname.slice(base.length)}` : pathname;
    return (
      relative === '/' ||
      relative === '/index.html' ||
      relative === '/index.svg' ||
      relative === '/index.xml'
    );
  } catch {
    return false;
  }
}

function boot(): void {
  const landing = isLandingPath();
  trapDOM();
  const style = document.createElement('style');
  style.textContent = `@font-face{font-family:'${FONT_FACE}';font-style:normal;font-weight:400;font-display:block;src:url('${FONT_FILE}') format('woff2');}`;
  document.head.appendChild(style);
  live = true;
  if (!landing) trackRoot(document);
  else documentEnabled = false;
  for (const root of lateRoots) processRoot(root);
  lateRoots.clear();
  interceptCopy();
  void document.fonts
    ?.load(`16px '${FONT_FACE}'`)
    .then(faces => {
      if (!faces || !faces.length) disableSubstitution();
    })
    .catch(() => disableSubstitution());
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

export function trackEncodedRoot(root: Document | ShadowRoot): void {
  trackRoot(root);
}

export { encode as subEncode, decode as subDecode };
