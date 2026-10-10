export let shadowHost: ShadowRoot | null = null;

export function setShadowHost(host: ShadowRoot | null): void {
  shadowHost = host;
}

export function host(): ShadowRoot | Document {
  if (shadowHost) return shadowHost;
  if (typeof document !== 'undefined') return document;
  throw new Error('[shadow] no document');
}

export function appendHost(node: Node): void {
  if (shadowHost) {
    shadowHost.appendChild(node);
    return;
  }
  if (typeof document === 'undefined') return;
  const isHead =
    node instanceof HTMLStyleElement || (node instanceof HTMLLinkElement && node.rel !== 'icon');
  const parent =
    (isHead ? document.head : document.body) ?? document.documentElement;
  parent.appendChild(node);
}

export function prependHost(node: Node): void {
  if (shadowHost) {
    shadowHost.insertBefore(node, shadowHost.firstChild);
    return;
  }
  if (typeof document === 'undefined') return;
  const parent = document.head ?? document.documentElement;
  parent.insertBefore(node, parent.firstChild);
}
