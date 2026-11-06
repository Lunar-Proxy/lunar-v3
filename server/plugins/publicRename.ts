import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import crypto from 'crypto';
import { getVirtualWasmPath, loadBuildManifest } from './buildConfig';

const distClient = path.resolve('dist/client');
const distServer = path.resolve('dist/server');
const publicDir = path.resolve('public');
const RANDOMIZED_PUBLIC_DIRS = ['a/space/', 'icons/search-engines/'];

const manifest = loadBuildManifest();
const engineDir = manifest ? manifest.engineDir.replace(/^\/|\/$/g, '') : 'v1/engine';
const seededSw = manifest ? manifest.sw.replace(/^\//, '') : null;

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
      publicFiles.add(rel);
    }
  }
  return publicFiles;
}

function shouldSkip(rel: string, publicFiles: Set<string>): boolean {
  if (rel.startsWith('_astro/')) return true;
  if (rel === 'robots.txt') return true;
  if (path.basename(rel).startsWith('txtd-')) return true;
  if (seededSw && rel === seededSw) return true;
  if (rel === 'entry.mjs' || rel === 'entry2.mjs') return true;
  if (
    publicFiles.has(rel) &&
    !RANDOMIZED_PUBLIC_DIRS.some(directory => rel.startsWith(directory))
  )
    return true;
  return false;
}

const clientEngineDir = path.join(distClient, engineDir);
const serverEngineDir = path.join(distServer, engineDir);
if (fsSync.existsSync(serverEngineDir)) {
  fsSync.rmSync(clientEngineDir, { recursive: true, force: true });
  fsSync.cpSync(serverEngineDir, clientEngineDir, { recursive: true });
}

async function buildRenameMap(publicFiles: Set<string>): Promise<Map<string, string>> {
  const renameMap = new Map<string, string>();
  const usedNames = new Set<string>();
  const chunkPool = [
    'main',
    'vendor',
    'runtime',
    'client',
    'polyfills',
    'app',
    'common',
    'shared',
    'module',
    'core',
    'utils',
    'store',
    'query',
    'hooks',
    'format',
    'index',
    'entry',
    'bundle',
    'chunk',
    'page',
    'layout',
    'loader',
    'helper',
    'lib',
  ];
  for (const dir of [distClient, distServer]) {
    const files = await listFiles(dir);
    const entries = files.map(filePath => {
      const rel = toPosix(path.relative(dir, filePath));
      return { filePath, rel };
    });

    for (const { rel } of entries) {
      if (renameMap.has(rel)) continue;
      if (shouldSkip(rel, publicFiles)) continue;
      const ext = path.extname(rel);
      const content = await fs.readFile(path.join(dir, rel));
      const contentHash = crypto
        .createHash('sha256')
        .update(content)
        .digest('base64url')
        .slice(0, 8);
      const buildHash = manifest?.buildId.slice(0, 8) ?? randomHash(8);
      const pathHash = crypto.createHash('sha256').update(rel).digest('base64url').slice(0, 4);
      const hash = `${contentHash}${buildHash}${pathHash}`;
      const poolIndex = [...pathHash].reduce((sum, char) => sum + char.charCodeAt(0), 0) % chunkPool.length;
      const directory = rel.startsWith(`${engineDir}/`) ? engineDir : 'chunks';
      let name: string;
      let collision = 0;
      do {
        const poolName = chunkPool[(poolIndex + collision) % chunkPool.length];
        name = `${directory}/${poolName}.${hash}${collision ? `_${collision}` : ''}${ext}`;
        collision++;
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

      const withoutExternalSourceMaps = content.replace(
        /\/\/[#@]\s*sourceMappingURL=(?!data:)\S+/g,
        '',
      );
      if (withoutExternalSourceMaps !== content) {
        content = withoutExternalSourceMaps;
        changed = true;
      }

      if (changed) {
        await fs.writeFile(filePath, content, 'utf8');
      }
    }),
  );
}

async function main() {
  const publicFiles = await readPublicFiles();
  for (const dir of [distClient, distServer]) {
    try {
      await fs.rm(path.join(dir, 'sw.js'), { force: true });
    } catch {}
  }
  const renameMap = await buildRenameMap(publicFiles);
  await renameFiles(renameMap);
  await writeSeededSw(renameMap);
  await replaceRefs(distClient, renameMap);
  await replaceRefs(distServer, renameMap);
}

async function writeSeededSw(renameMap: Map<string, string>) {
  if (!manifest) return;
  const preRename = manifest.engine.controllerSw.replace(/^\//, '');
  let controllerSw: string | null = null;
  for (const [oldRel, newRel] of renameMap) {
    if (oldRel === preRename) controllerSw = `/${newRel}`;
  }
  if (!controllerSw) return;
  const virtualWasmPath = getVirtualWasmPath(manifest);
  const preRenameWasm = manifest.engine.wasm.replace(/^\//, '');
  let staticWasmPath = manifest.engine.wasm;
  for (const [oldRel, newRel] of renameMap) {
    if (oldRel === preRenameWasm) staticWasmPath = `/${newRel}`;
  }
  const content =
    `importScripts(${JSON.stringify(controllerSw)});\n` +
    `self.addEventListener('install', event => { event.waitUntil(self.skipWaiting()); });\n` +
    `addEventListener('fetch', e => {\n` +
    `  const requestPath = new URL(e.request.url).pathname;\n` +
    `  if (requestPath.startsWith(${JSON.stringify(manifest.prefix)}) && requestPath.endsWith(${JSON.stringify(`/${virtualWasmPath}`)})) {\n` +
    `    e.respondWith((async () => {\n` +
    `      if (!self.__wasmPayload) {\n` +
    `        const res = await fetch(${JSON.stringify(staticWasmPath)});\n` +
    `        const bytes = new Uint8Array(await res.arrayBuffer());\n` +
    `        let bin = '';\n` +
    `        const step = 0x8000;\n` +
    `        for (let i = 0; i < bytes.length; i += step) {\n` +
    `          bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));\n` +
    `        }\n` +
    `        self.__wasmPayload = 'self.WASM = ' + JSON.stringify(btoa(bin)) + ';';\n` +
    `      }\n` +
    `      return new Response(self.__wasmPayload, { status: 200, headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-store' } });\n` +
    `    })());\n` +
    `    return;\n` +
    `  }\n` +
    `  if ($scramjetController.shouldRoute(e)) e.respondWith($scramjetController.route(e));\n` +
    `});\n` +
    `self.addEventListener('activate', event => {\n` +
    `  event.waitUntil(self.clients.claim());\n` +
    `});\n`;
  const swName = manifest.sw.replace(/^\//, '');
  for (const dir of [distClient, distServer]) {
    try {
      await fs.rm(path.join(dir, 'sw.js'), { force: true });
    } catch {}
  }
  await fs.writeFile(path.join(distClient, swName), content);
  console.log(`[rename] sw → ${manifest.sw} (imports ${controllerSw}, wasm → ${staticWasmPath})`);
}

main().catch(console.error);
