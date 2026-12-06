import fs from 'node:fs/promises';
import path from 'node:path';

export async function listFiles(
  dir: string,
  options: { ignoreErrors?: boolean } = {},
): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const nested = await Promise.all(
      entries.map(entry => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? listFiles(full, options) : [full];
      }),
    );
    return nested.flat();
  } catch (error) {
    if (options.ignoreErrors) return [];
    throw error;
  }
}
