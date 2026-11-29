export let host: ShadowRoot | Document =
  typeof document === 'undefined' ? ({} as Document) : document;

export function setShadowHost(root: ShadowRoot | null): void {
  if (root) host = root;
}

export function appendHost(node: Node): void {
  if (host instanceof ShadowRoot) {
    host.appendChild(node);
    return;
  }
  const isHead =
    node instanceof HTMLStyleElement || (node instanceof HTMLLinkElement && node.rel !== 'icon');
  const parent = (isHead ? document.head : document.body) ?? document.documentElement;
  parent.appendChild(node);
}

export function prependHost(node: Node): void {
  if (host instanceof ShadowRoot) {
    host.insertBefore(node, host.firstChild);
    return;
  }
  const parent = document.head ?? document.documentElement;
  parent.insertBefore(node, parent.firstChild);
}
