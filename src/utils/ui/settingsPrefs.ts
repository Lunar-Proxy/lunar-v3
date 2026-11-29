export type LinkTargetBehavior = 'new-tab' | 'same-tab';
const PREFIX = 'lunar.settings.';

export function readSetting<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(PREFIX + key);
    return value == null ? fallback : (JSON.parse(value) as T);
  } catch {
    return fallback;
  }
}

export function writeSetting<T>(key: string, value: T): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {}
}

export function getLinkTargetBehavior(): LinkTargetBehavior {
  return readSetting<LinkTargetBehavior>('newLinkBehavior', 'new-tab');
}
