export function fetchWithTimeout(
  url: string,
  opts: RequestInit = {},
  ms = 12000,
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  const signal = opts.signal ? combineSignals(opts.signal, ctrl.signal) : ctrl.signal;
  return fetch(url, { ...opts, signal }).finally(() => clearTimeout(timer));
}

function combineSignals(a: AbortSignal, b: AbortSignal): AbortSignal {
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  a.addEventListener('abort', onAbort);
  b.addEventListener('abort', onAbort);
  if (a.aborted || b.aborted) ctrl.abort();
  return ctrl.signal;
}

export function el(id: string): HTMLElement {
  return document.getElementById(id)!;
}

export function elSafe(id: string): HTMLElement | null {
  return document.getElementById(id);
}

export function fmt(s: number): string {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return m + ':' + String(sec).padStart(2, '0');
}

export function h(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
