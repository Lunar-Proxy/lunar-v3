import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import JavaScriptObfuscator from 'javascript-obfuscator';

const distClient = path.resolve('dist/client');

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

// files at or under this size get the full app tier; bigger ones get a fast
// light tier so nothing ships unobfuscated (e.g. the ~2MB scramjet chunk).
const MAX_APP_SIZE = 400_000;
const ALIAS = 'veildens';

function stripScramjet(code: string): string {
  return code
    .replaceAll('SCRAMJET', ALIAS.toUpperCase())
    .replaceAll('Scramjet', ALIAS[0].toUpperCase() + ALIAS.slice(1))
    .replaceAll('scramjet', ALIAS);
}

function stripScramjetBinary(buf: Buffer): Buffer | null {
  const src = Buffer.from('scramjet', 'utf8');
  const dst = Buffer.from(ALIAS, 'utf8');
  const out = Buffer.from(buf);
  let idx = 0;
  let changed = false;
  while ((idx = out.indexOf(src, idx)) !== -1) {
    dst.copy(out, idx);
    idx += dst.length;
    changed = true;
  }
  return changed ? out : null;
}

function fixRegex(code: string): string {
  return code.replace(
    /\(\?i:(\w+)\)/g,
    (_, word) =>
      '(?:' +
      word
        .split('')
        .map((c: string) => `[${c.toLowerCase()}${c.toUpperCase()}]`)
        .join('') +
      ')',
  );
}

function isScript(filePath: string): boolean {
  return filePath.endsWith('.js') || filePath.endsWith('.mjs');
}

const reservedNamesAll = ['^\\$veildens', '^\\$veildens\\$', '^\\$veildensController$'];
const reservedStringsAll = ['\\$veildens', 'veildensController', 'veildens\\$'];

// Shared base so the output looks like ordinary minified production JS
// (short identifiers, no debugProtection/selfDefending/unicode escapes).
const base: JavaScriptObfuscator.ObfuscatorOptions = {
  compact: true,
  reservedNames: reservedNamesAll,
  reservedStrings: reservedStringsAll,
  debugProtection: false,
  identifierNamesGenerator: 'mangled',
  log: false,
  renameGlobals: false,
  selfDefending: false,
  simplify: true,
  unicodeEscapeSequence: false,
};

// Engine (scramjet core/controller): moderate control-flow flattening, no
// string array (keeps the proxy transport fast and compact).
const engineOpts: JavaScriptObfuscator.ObfuscatorOptions = {
  ...base,
  controlFlowFlattening: true,
  controlFlowFlatteningThreshold: 0.1,
  deadCodeInjection: false,
  numbersToExpressions: true,
  splitStrings: false,
  stringArray: false,
  transformObjectKeys: false,
};

// App chunks + sw: full treatment but tuned to read as normal minified code.
const appOpts: JavaScriptObfuscator.ObfuscatorOptions = {
  ...base,
  controlFlowFlattening: true,
  controlFlowFlatteningThreshold: 0.2,
  deadCodeInjection: false,
  numbersToExpressions: true,
  splitStrings: true,
  splitStringsChunkLength: 20,
  stringArray: true,
  stringArrayCallsTransform: true,
  stringArrayCallsTransformThreshold: 0.3,
  stringArrayEncoding: ['base64'],
  stringArrayIndexShift: true,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayWrappersCount: 1,
  stringArrayWrappersChainedCalls: false,
  stringArrayWrappersParametersMaxCount: 2,
  stringArrayWrappersTypes: ['function'],
  stringArrayThreshold: 0.3,
  transformObjectKeys: true,
};

// Big vendor/proxy chunks (> MAX_APP_SIZE): these are single bundled modules
// (e.g. libcurl-transport ships one ~2MB file), so Rollup can't split them via
// manualChunks. Give them a fast-but-real tier: mangled identifiers, number
// scrambling and light control-flow flattening (cheap here because most of the
// weight is inert base64 wasm data, not code).
const bigOpts: JavaScriptObfuscator.ObfuscatorOptions = {
  ...base,
  controlFlowFlattening: true,
  controlFlowFlatteningThreshold: 0.1,
  deadCodeInjection: false,
  numbersToExpressions: true,
  splitStrings: false,
  stringArray: false,
  transformObjectKeys: false,
};

// The app's URL codec is serialized via .toString() and injected into every
// proxied page, so its chunk must stay self-contained: no string array, no
// control-flow flattening, no object-key transforms (all of those introduce
// references to module-scope helpers that don't exist in the page scope).
const codecOpts: JavaScriptObfuscator.ObfuscatorOptions = {
  ...base,
  controlFlowFlattening: false,
  deadCodeInjection: false,
  numbersToExpressions: false,
  splitStrings: false,
  stringArray: false,
  transformObjectKeys: false,
};

// The hex codec's decode is the only code in the bundle that matches
// 1-or-2-char groups, so this regex literal reliably identifies the chunk.
function isCodecScript(code: string): boolean {
  return code.includes('/.{1,2}/g');
}

function pickOpts(
  filePath: string,
  code: string,
): { opts: JavaScriptObfuscator.ObfuscatorOptions; tier: string } {
  if (filePath.includes('v1/engine')) return { opts: engineOpts, tier: 'engine' };
  if (isCodecScript(code)) return { opts: codecOpts, tier: 'codec' };
  let size = 0;
  try {
    size = fsSync.statSync(filePath).size;
  } catch {}
  if (size > MAX_APP_SIZE) return { opts: bigOpts, tier: 'big' };
  return { opts: appOpts, tier: 'app' };
}

async function main() {
  const allFiles = (await listFiles(distClient)).filter(
    f => f.endsWith('.js') || f.endsWith('.mjs') || f.endsWith('.html') || f.endsWith('.wasm'),
  );

  const stripTasks = allFiles.map(async filePath => {
    if (filePath.endsWith('.wasm')) {
      const buf = await fs.readFile(filePath);
      const patched = stripScramjetBinary(buf);
      if (patched) {
        await fs.writeFile(filePath, patched);
        return true;
      }
      return false;
    }
    const code = await fs.readFile(filePath, 'utf8');
    const patched = stripScramjet(code);
    if (patched !== code) {
      await fs.writeFile(filePath, patched, 'utf8');
      return true;
    }
    return false;
  });

  const stripResults = await Promise.all(stripTasks);
  const stripped = stripResults.filter(Boolean).length;
  console.log(`[obfuscate] stripped scramjet from ${stripped} files`);

  const files = allFiles.filter(isScript);

  const obfuscateTasks = files.map(async filePath => {
    const label = path.relative(distClient, filePath);
    let code = await fs.readFile(filePath, 'utf8');
    code = fixRegex(code);

    const { opts, tier } = pickOpts(filePath, code);

    try {
      const result = JavaScriptObfuscator.obfuscate(code, opts);
      await fs.writeFile(filePath, result.getObfuscatedCode(), 'utf8');
      console.log(`[obfuscate] [${tier}] ${label}`);
      return true;
    } catch (err) {
      console.log(`[obfuscate] skipped ${label}: ${(err as Error).message.split('\n')[0]}`);
      return false;
    }
  });

  const obfuscateResults = await Promise.all(obfuscateTasks);
  const processed = obfuscateResults.filter(Boolean).length;
  console.log(`[obfuscate] ${processed} files processed`);
}

main().catch(console.error);