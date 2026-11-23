// todo: get better way to do all this, i mean stops detection but this is probaly really bad (had)
export function normalizeScramjetMarkers(source: string): string {
  return source
    .replace(
      'document.querySelectorAll("script[scramjet-injected]").forEach(script => script.remove());',
      'document.querySelectorAll("script").forEach(script => { if (script.hasAttribute("scramjet-injected")) script.remove(); });',
    )
    .replaceAll('script[scramjet-injected]', 'script[\\\\scramjet-injected]');
}

export function exposeScramjetController(source: string): string {
  return source.replace(
    /,\$scramjetController=(\w+)\}\)\(\);/,
    ',globalThis.$scramjetController=$1})();',
  );
}
