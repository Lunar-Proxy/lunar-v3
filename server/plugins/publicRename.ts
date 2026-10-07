import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import crypto from 'crypto';

const distClient = path.resolve('dist/client');
const distServer = path.resolve('dist/server');
const publicDir = path.resolve('public');

async function listFiles(dir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const nested = await Promise.all(
      entries.map(entry => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? listFiles(full) : [full];
      }),
    );
    return nested.flat();
  } catch {
    return [];
  }
}

function toPosix(p: string): string {
  return p.replace(/\\/g, '/');
}

function randomHash(len = 8): string {
  return crypto.randomBytes(len).toString('base64url').slice(0, len);
}

async function readPublicFiles(): Promise<Set<string>> {
  const publicFiles = new Set<string>();
  if (fsSync.existsSync(publicDir)) {
    const listed = await listFiles(publicDir);
    for (const filePath of listed) {
      const rel = toPosix(path.relative(publicDir, filePath));
      if (!rel.includes('/')) continue;
      publicFiles.add(rel);
    }
  }
  return publicFiles;
}

function shouldSkip(rel: string, publicFiles: Set<string>): boolean {
  if (rel.startsWith('_astro/')) return true;
  if (path.basename(rel) === 'w.wasm') return true;
  if (rel === 'entry.mjs' || rel === 'entry2.mjs') return true;
  if (publicFiles.has(rel)) return true;
  return false;
}

const clientEngineDir = path.join(distClient, 'v1/engine');
const serverEngineDir = path.join(distServer, 'v1/engine');
if (fsSync.existsSync(serverEngineDir)) {
  fsSync.rmSync(clientEngineDir, { recursive: true, force: true });
  fsSync.cpSync(serverEngineDir, clientEngineDir, { recursive: true });
}

async function buildRenameMap(publicFiles: Set<string>): Promise<Map<string, string>> {
  const renameMap = new Map<string, string>();
  const usedNames = new Set<string>();

  for (const dir of [distClient, distServer]) {
    const files = await listFiles(dir);
    const entries = files.map(filePath => {
      const rel = toPosix(path.relative(dir, filePath));
      return { filePath, rel };
    });

    for (const { rel } of entries) {
      if (shouldSkip(rel, publicFiles)) continue;
      const ext = path.extname(rel);
      const content = await fs.readFile(path.join(dir, rel));
      const hash = crypto.createHash('sha256').update(content).digest('base64url').slice(0, 12);
      let name: string;
      do {
        if (rel.startsWith('v1/engine/')) {
          name = `v1/engine/${hash}-${randomHash(4)}${ext}`;
        } else if (rel === 'sw.js') {
          name = `${hash}-${randomHash(4)}${ext}`;
        } else {
          name = `chunks/${hash}-${randomHash(4)}${ext}`;
        }
      } while (usedNames.has(name));
      usedNames.add(name);
      renameMap.set(rel, name);
    }
  }
  return renameMap;
}

async function renameFiles(renameMap: Map<string, string>) {
  const tasks: Promise<void>[] = [];
  for (const [rel, newRel] of renameMap) {
    for (const dir of [distClient, distServer]) {
      const oldPath = path.join(dir, rel);
      const newPath = path.join(dir, newRel);
      tasks.push(
        (async () => {
          try {
            await fs.mkdir(path.dirname(newPath), { recursive: true });
            await fs.rename(oldPath, newPath);
          } catch {}
        })(),
      );
    }
  }
  await Promise.all(tasks);
}

const entry2Path = path.join(distServer, 'entry2.mjs');

async function replaceRefs(rootDir: string, renameMap: Map<string, string>) {
  const files = (await listFiles(rootDir)).filter(filePath => {
    const ext = path.extname(filePath);
    return ['.js', '.mjs', '.html', '.css', '.ts', '.json'].includes(ext);
  });

  const pairs = Array.from(renameMap.entries())
    .map(([oldRel, newRel]) => ({
      oldRel: toPosix(oldRel),
      newRel: toPosix(newRel),
    }))
    .sort((a, b) => b.oldRel.length - a.oldRel.length);

  await Promise.all(
    files.map(async filePath => {
      const fileRel = toPosix(path.relative(rootDir, filePath));
      const fileDir = path.posix.dirname(fileRel);
      let content = await fs.readFile(filePath, 'utf8');

      const sourceMapTokens = new Map<string, string>();
      content = content.replace(/\/\/[#@]\s*sourceMappingURL=\S+/g, match => {
        const token = `__SMAP_${randomHash(10)}__`;
        sourceMapTokens.set(token, match);
        return token;
      });

      let changed = false;
      for (const { oldRel, newRel } of pairs) {
        const replacements: [string, string][] = [
          [`/${oldRel}`, `/${newRel}`],
          [oldRel, newRel],
        ];

        const relOldRaw = toPosix(path.posix.relative(fileDir, oldRel));
        const relNewRaw = toPosix(path.posix.relative(fileDir, newRel));
        const relOld = relOldRaw.startsWith('.') ? relOldRaw : `./${relOldRaw}`;
        const relNew = relNewRaw.startsWith('.') ? relNewRaw : `./${relNewRaw}`;
        if (relOld !== '.') replacements.push([relOld, relNew]);

        for (const [from, to] of replacements) {
          if (from !== to && content.includes(from)) {
            content = content.replaceAll(from, to);
            changed = true;
          }
        }
      }

      for (const [token, original] of sourceMapTokens) {
        let restored = original;
        for (const { oldRel, newRel } of pairs) {
          if (restored.includes(`/${oldRel}`))
            restored = restored.replaceAll(`/${oldRel}`, `/${newRel}`);
          if (restored.includes(oldRel)) restored = restored.replaceAll(oldRel, newRel);
        }
        content = content.replaceAll(token, restored);
      }

      if (changed) {
        await fs.writeFile(filePath, content, 'utf8');
      }
    }),
  );
}

async function main() {
  const publicFiles = await readPublicFiles();
  const renameMap = await buildRenameMap(publicFiles);
  await renameFiles(renameMap);
  await replaceRefs(distClient, renameMap);
  await replaceRefs(distServer, renameMap);
}

main().catch(console.error);
