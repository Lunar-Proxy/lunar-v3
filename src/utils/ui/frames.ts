export function forEachFrame(
  root: ParentNode,
  callback: (frame: HTMLIFrameElement) => void,
): () => void {
  root.querySelectorAll<HTMLIFrameElement>('iframe').forEach(callback);
  const observer = new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node instanceof HTMLIFrameElement) callback(node);
        node.querySelectorAll<HTMLIFrameElement>('iframe').forEach(callback);
      }
    }
  });
  observer.observe(root as Node, { childList: true, subtree: true });
  return () => observer.disconnect();
}
