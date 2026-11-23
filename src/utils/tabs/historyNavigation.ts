export type HistoryDirection = -1 | 1;

export type HistoryFrame = {
  back?: () => void;
  forward?: () => void;
};

function normalizeUrl(value: string): string {
  try {
    const url = new URL(value);
    url.pathname = url.pathname.replace(/\/$/, '') || '/';
    return url.href;
  } catch {
    return value.replace(/\/$/, '');
  }
}

export function stepFrameHistory(
  frame: HistoryFrame | null | undefined,
  direction: HistoryDirection,
): boolean {
  const step = direction === -1 ? frame?.back : frame?.forward;
  if (typeof step !== 'function') return false;
  step.call(frame);
  return true;
}

export function reconcileHistoryMove(
  entries: string[],
  targetIndex: number,
  direction: HistoryDirection,
  actualUrl: string,
): { entries: string[]; index: number } {
  const normalizedActual = normalizeUrl(actualUrl);
  if (entries[targetIndex] && normalizeUrl(entries[targetIndex]) === normalizedActual)
    return { entries, index: targetIndex };
  if (targetIndex < 0 || targetIndex >= entries.length)
    return { entries, index: targetIndex - direction };
  const reconciled = entries.slice();
  reconciled[targetIndex] = actualUrl;
  return { entries: reconciled, index: targetIndex };
}
