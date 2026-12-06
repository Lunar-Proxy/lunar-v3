import { readStored, writeStored } from '../storage';

export type LinkTargetBehavior = 'new-tab' | 'same-tab';
const PREFIX = 'lunar.settings.';

export function readSetting<T>(key: string, fallback: T): T {
  return readStored<T>(PREFIX + key, fallback);
}

export function writeSetting<T>(key: string, value: T): void {
  writeStored(PREFIX + key, value);
}

export function getLinkTargetBehavior(): LinkTargetBehavior {
  return readSetting<LinkTargetBehavior>('newLinkBehavior', 'new-tab');
}
