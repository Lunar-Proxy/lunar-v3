import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import crypto from 'crypto';
import { engineNamePool, getVirtualWasmPath, loadBuildManifest } from './buildConfig';
import { listFiles } from './files';
import { renderServiceWorker } from './serviceWorkerTemplate';

const distClient = path.resolve('dist/client');
const distServer = path.resolve('dist/server');
const publicDir = path.resolve('public');
const RANDOMIZED_PUBLIC_DIRS = ['a/space/', 'icons/search-engines/'];

const manifest = loadBuildManifest();
const engineDir = manifest ? manifest.engineDir.replace(/^\/|\/$/g, '') : 'v1/engine';
const seededSw = manifest ? manifest.sw.replace(/^\//, '') : null;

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
  if (rel === 'robots.txt') return true;
  if (path.basename(rel).startsWith('txtd-')) return true;
  if (seededSw && rel === seededSw) return true;
  if (rel === 'entry.mjs' || rel === 'entry2.mjs') return true;
  if (publicFiles.has(rel) && !RANDOMIZED_PUBLIC_DIRS.some(directory => rel.startsWith(directory)))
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
  const chunkPool = engineNamePool;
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
      const poolIndex =
        [...pathHash].reduce((sum, char) => sum + char.charCodeAt(0), 0) % chunkPool.length;
      const directory = rel.startsWith(`${engineDir}/`) ? engineDir : 'chunks';
      const outputExt = ext === '.css' && !process.env.STATIC_BUILD ? '.sty' : ext;
      let name: string;
      let collision = 0;
      do {
        const poolName = chunkPool[(poolIndex + collision) % chunkPool.length];
        name = `${directory}/${poolName}.${hash}${collision ? `_${collision}` : ''}${outputExt}`;
        collision++;
      } while (usedNames.has(name));
      usedNames.add(name);
      renameMap.set(rel, name);
    }
  }
  return renameMap;
}

async function renameFiles(renameMap: Map<string, string>) {
  for (const [rel, newRel] of renameMap) {
    for (const dir of [distClient, distServer]) {
      const oldPath = path.join(dir, rel);
      const newPath = path.join(dir, newRel);
      try {
        await fs.access(oldPath);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
        throw error;
      }
      await fs.mkdir(path.dirname(newPath), { recursive: true });
      await fs.rename(oldPath, newPath);
    }
  }
}

type RefPair = { oldRel: string; newRel: string };
type RefReplacer = { pattern: RegExp; replacements: Map<string, string> };

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const replacers = new Map<string, RefReplacer>();

function refReplacerFor(fileDir: string, pairs: RefPair[]): RefReplacer {
  const cached = replacers.get(fileDir);
  if (cached) return cached;

  const replacements = new Map<string, string>();
  for (const { oldRel, newRel } of pairs) {
    replacements.set(`/${oldRel}`, `/${newRel}`);
    replacements.set(oldRel, newRel);

    const relOldRaw = toPosix(path.posix.relative(fileDir, oldRel));
    const relNewRaw = toPosix(path.posix.relative(fileDir, newRel));
    const relOld = relOldRaw.startsWith('.') ? relOldRaw : `./${relOldRaw}`;
    const relNew = relNewRaw.startsWith('.') ? relNewRaw : `./${relNewRaw}`;
    if (relOld !== '.') replacements.set(relOld, relNew);
  }

  const ordered = [...replacements.keys()].sort((a, b) => b.length - a.length);
  const pattern = new RegExp(ordered.map(escapeRegExp).join('|'), 'g');
  const replacer = { pattern, replacements };
  replacers.set(fileDir, replacer);
  return replacer;
}

async function replaceRefs(rootDir: string, renameMap: Map<string, string>) {
  const files = (await listFiles(rootDir)).filter(filePath => {
    const ext = path.extname(filePath);
    return ['.js', '.mjs', '.html', '.css', '.sty', '.ts', '.json'].includes(ext);
  });

  const pairs: RefPair[] = Array.from(renameMap.entries())
    .map(([oldRel, newRel]) => ({
      oldRel: toPosix(oldRel),
      newRel: toPosix(newRel),
    }))
    .sort((a, b) => b.oldRel.length - a.oldRel.length);

  await Promise.all(
    files.map(async filePath => {
      const fileRel = toPosix(path.relative(rootDir, filePath));
      const fileDir = path.posix.dirname(fileRel);
      const original = await fs.readFile(filePath, 'utf8');
      let content = original;

      const sourceMapTokens = new Map<string, string>();
      content = content.replace(/\/\/[#@]\s*sourceMappingURL=\S+/g, match => {
        const token = `__SMAP_${randomHash(10)}__`;
        sourceMapTokens.set(token, match);
        return token;
      });

      const { pattern, replacements } = refReplacerFor(fileDir, pairs);
      content = content.replace(pattern, match => replacements.get(match) ?? match);

      for (const [token, originalComment] of sourceMapTokens) {
        let restored = originalComment;
        for (const { oldRel, newRel } of pairs) {
          if (restored.includes(`/${oldRel}`))
            restored = restored.replaceAll(`/${oldRel}`, `/${newRel}`);
          if (restored.includes(oldRel)) restored = restored.replaceAll(oldRel, newRel);
        }
        content = content.replaceAll(token, restored);
      }

      content = content.replace(/\/\/[#@]\s*sourceMappingURL=(?!data:)\S+/g, '');

      if (content !== original) {
        await fs.writeFile(filePath, content, 'utf8');
      }
    }),
  );
}

async function main() {
  if (!manifest) throw new Error('[rename] build manifest is missing; run the astro build first');
  const publicFiles = await readPublicFiles();
  const swName = manifest.sw.replace(/^\//, '');
  for (const dir of [distClient, distServer]) {
    try {
      await fs.rm(path.join(dir, swName), { force: true });
    } catch {}
  }
  const renameMap = await buildRenameMap(publicFiles);
  await renameFiles(renameMap);
  await fs.writeFile(
    path.resolve('dist/asset-map.json'),
    `${JSON.stringify(Object.fromEntries(renameMap), null, 2)}\n`,
  );
  await writeSeededSw(renameMap);
  if (swName !== 'sw.js') {
    try {
      await fs.rm(path.join(distClient, 'sw.js'), { force: true });
    } catch {}
  }
  await replaceRefs(distClient, renameMap);
  await replaceRefs(distServer, renameMap);
}

async function writeSeededSw(renameMap: Map<string, string>) {
  if (!manifest) throw new Error('[rename] build manifest is missing');
  const preRename = manifest.engine.controllerSw.replace(/^\//, '');
  let controllerSw: string | null = null;
  for (const [oldRel, newRel] of renameMap) {
    if (oldRel === preRename) controllerSw = `/${newRel}`;
  }
  if (!controllerSw) {
    throw new Error(`[rename] controller service worker ${preRename} was not renamed`);
  }
  const virtualWasmPath = getVirtualWasmPath(manifest);
  const preRenameWasm = manifest.engine.wasm.replace(/^\//, '');
  let staticWasmPath = manifest.engine.wasm;
  for (const [oldRel, newRel] of renameMap) {
    if (oldRel === preRenameWasm) staticWasmPath = `/${newRel}`;
  }
  const template = await fs.readFile(path.join(publicDir, 'sw.js'), 'utf8');
  const content = renderServiceWorker(template, {
    controllerScript: controllerSw,
    prefix: manifest.prefix,
    virtualWasm: virtualWasmPath,
    wasmAsset: staticWasmPath,
    staticBuild: Boolean(process.env.STATIC_BUILD),
  });
  const swName = manifest.sw.replace(/^\//, '');
  await fs.writeFile(path.join(distClient, swName), content);
  console.log(`[rename] sw → ${manifest.sw} (imports ${controllerSw}, wasm → ${staticWasmPath})`);
}

main().catch(error => {
  console.error('[rename] failed:', error);
  process.exitCode = 1;
});
