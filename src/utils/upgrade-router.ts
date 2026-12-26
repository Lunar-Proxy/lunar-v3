type BuildWithNetwork<T> = {
  network?: T;
};

type NetworkWithPath = {
  path: string;
};

function pathnameOf(requestUrl: string | undefined): string | null {
  if (!requestUrl) return null;
  try {
    return new URL(requestUrl, 'http://localhost').pathname;
  } catch {
    return null;
  }
}

export function routeUpgrade<T extends NetworkWithPath>(
  requestUrl: string | undefined,
  builds: BuildWithNetwork<T>[],
  routeFramed: (network: T) => void,
  reject: () => void,
): void {
  const pathname = pathnameOf(requestUrl);
  if (pathname) {
    for (let i = builds.length - 1; i >= 0; i--) {
      const network = builds[i]?.network;
      if (network?.path === pathname) {
        routeFramed(network);
        return;
      }
    }
  }
  reject();
}
