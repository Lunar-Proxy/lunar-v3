import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import JavaScriptObfuscator from 'javascript-obfuscator';

const distClient = path.resolve('dist/client');

let enginePaths = ['v1/engine'];
try {
  const manifest = JSON.parse(
    fsSync.readFileSync(path.resolve('dist/.paths.json'), 'utf8'),
  ) as { engine?: string };
  if (manifest.engine) enginePaths.push(manifest.engine);
} catch {}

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

const MAX_APP_SIZE = 400_000;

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

const reservedNamesAll = ['^\\$scramjet', '^\\$scramjet\\$', '^\\$scramjetController$'];
const reservedStringsAll = ['\\$scramjet', 'scramjetController', 'scramjet\\$'];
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

const codecOpts: JavaScriptObfuscator.ObfuscatorOptions = {
  ...base,
  controlFlowFlattening: false,
  deadCodeInjection: false,
  numbersToExpressions: false,
  splitStrings: false,
  stringArray: false,
  transformObjectKeys: false,
};

function isCodecScript(code: string): boolean {
  return code.includes('/.{1,2}/g');
}

function pickOpts(
  filePath: string,
  code: string,
): { opts: JavaScriptObfuscator.ObfuscatorOptions; tier: string } {
  if (enginePaths.some(p => filePath.includes(p))) return { opts: engineOpts, tier: 'engine' };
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