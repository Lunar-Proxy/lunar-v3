type ScramjetUtils = typeof import('@mercuryworkshop/scramjet-utils');

let pending: Promise<ScramjetUtils> | null = null;

export function loadScramjetUtils(): Promise<ScramjetUtils> {
  pending ??= import('@mercuryworkshop/scramjet-utils').catch(error => {
    pending = null;
    throw error;
  });
  return pending;
}
