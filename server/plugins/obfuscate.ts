import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import JavaScriptObfuscator from 'javascript-obfuscator';
import { pathToFileURL } from 'node:url';
import { caseSensitiveArtifactWords, loadBuildManifest } from './buildConfig';
import { listFiles } from './files';
import { normalizeScramjetMarkers } from './scramjetMarkers';

const distClient = path.resolve('dist/client');
const distServer = path.resolve('dist/server');
const manifest = loadBuildManifest();

const SCRUB_WORDS = [
  'scramjet',
  'scram',
  'wisp',
  'bare',
  'libcurl',
  'epoxy',
  'ultraviolet',
  'mercuryworkshop',
  'settransport',
  'workerconnection',
];

const SCRUB_EXCLUDED = ['proxy', 'rawproxy', 'proxy-transports'];

function activeVocabulary(): Record<string, string> | null {
  if (!manifest) return null;
  const out: Record<string, string> = {};
  for (const word of SCRUB_WORDS) {
    if (manifest.vocabulary[word]) out[word] = manifest.vocabulary[word];
  }
  return out;
}

const ALIAS = 'veildens';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function asciiLower(byte: number): number {
  return byte >= 0x41 && byte <= 0x5a ? byte + 0x20 : byte;
}

function replaceAscii(
  source: Buffer,
  needle: Buffer,
  replacement: Buffer,
  caseSensitive: boolean,
): number {
  let replacements = 0;
  for (let offset = 0; offset <= source.length - needle.length;) {
    let matches = true;
    for (let index = 0; index < needle.length; index++) {
      const a = source[offset + index];
      const b = needle[index];
      if (caseSensitive ? a !== b : asciiLower(a) !== asciiLower(b)) {
        matches = false;
        break;
      }
    }
    if (!matches) {
      offset++;
      continue;
    }
    replacement.copy(source, offset);
    offset += replacement.length;
    replacements++;
  }
  return replacements;
}

function scrubBuffer(source: Buffer, vocabulary: Record<string, string>): number {
  const words = Object.keys(vocabulary).sort((a, b) => b.length - a.length);
  let replacements = 0;
  for (const word of words) {
    const needle = Buffer.from(word, 'ascii');
    const replacement = Buffer.from(vocabulary[word], 'ascii');
    if (needle.length !== replacement.length) {
      throw new Error(`Artifact token length changed for ${word}`);
    }
    replacements += replaceAscii(source, needle, replacement, caseSensitiveArtifactWords.has(word));
  }
  return replacements;
}

function legacyStripScramjet(code: string): string {
  return code
    .replaceAll('SCRAMJET', ALIAS.toUpperCase())
    .replaceAll('Scramjet', ALIAS[0].toUpperCase() + ALIAS.slice(1))
    .replaceAll('scramjet', ALIAS);
}

const ENCODED_RUN = /[A-Za-z0-9+/=]{48,}/g;
const ENCODED_SIGNAL = /[0-9+/=]/;
const MASK_CHAR = '~';

function scrubInlineWasm(value: string): string | null {
  const vocab = activeVocabulary();
  if (!vocab) return null;
  try {
    const bytes = Buffer.from(value, 'base64');
    if (bytes.length < 8 || bytes.readUInt32LE(0) !== 0x6d736100) return null;
    const scrubbed = Buffer.from(bytes);
    if (!scrubBuffer(scrubbed, vocab)) return null;
    const encoded = scrubbed.toString('base64');
    const candidate = encoded.replace(/=+$/, '');
    if (candidate.length !== value.replace(/=+$/, '').length) return null;
    return value.endsWith('=') ? encoded : candidate;
  } catch {
    return null;
  }
}

function maskEncodedLiterals(code: string): {
  masked: string;
  restore: (value: string) => string;
} {
  const originals: string[] = [];
  const masked = code.replace(ENCODED_RUN, full => {
    if (!ENCODED_SIGNAL.test(full)) return full;
    originals.push(scrubInlineWasm(full) ?? full);
    return MASK_CHAR.repeat(full.length);
  });
  return {
    masked,
    restore: (value: string) => {
      let index = 0;
      return value.replace(/~{48,}/g, full => {
        const original = originals[index++];
        return original === undefined ? full : original;
      });
    },
  };
}

const MAX_APP_SIZE = 400_000;

function stripArtifactText(code: string): string {
  const vocab = activeVocabulary();
  if (!vocab) return legacyStripScramjet(code);
  const { masked, restore } = maskEncodedLiterals(code);
  const buf = Buffer.from(masked, 'utf8');
  scrubBuffer(buf, vocab);
  return restore(buf.toString('utf8'));
}

function stripArtifactBinary(buf: Buffer): Buffer | null {
  const vocab = activeVocabulary();
  if (!vocab) {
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
  const out = Buffer.from(buf);
  const hits = scrubBuffer(out, vocab);
  return hits ? out : null;
}

function assertArtifacts(files: string[]): void {
  const strict = process.env.LUNAR_STRICT_ARTIFACTS === '1';
  const words = activeVocabulary() ? SCRUB_WORDS : ['scramjet', 'scram'];
  const hits = new Map<string, string[]>();
  const excludedHits = new Map<string, string[]>();
  for (const filePath of files) {
    if (!/\.(?:m?js|wasm)$/i.test(filePath)) continue;
    let source: Buffer;
    try {
      source = fsSync.readFileSync(filePath);
    } catch {
      continue;
    }
    const text = source.toString('latin1');
    const code = maskEncodedLiterals(text).masked;
    for (const word of SCRUB_EXCLUDED) {
      if (!new RegExp(escapeRegExp(word), 'i').test(code)) continue;
      if (!excludedHits.has(word)) excludedHits.set(word, []);
      excludedHits.get(word)!.push(path.relative(distClient, filePath));
    }
    for (const word of words) {
      const re = new RegExp(escapeRegExp(word), 'i');
      if (re.test(code)) {
        if (!hits.has(word)) hits.set(word, []);
        hits.get(word)!.push(path.relative(distClient, filePath));
      }
      if (!re.test(code) && re.test(text)) {
        console.log(
          `[obfuscate] note: "${word}" appears only inside encoded data in ${path.relative(distClient, filePath)}`,
        );
      }
    }
  }
  for (const [word, owners] of excludedHits) {
    console.log(
      `[obfuscate] note: "${word}" kept in ${owners.length} file(s) by policy (see SCRUB_EXCLUDED)`,
    );
  }
  for (const [word, owners] of hits) {
    const detail = `${word} remains in ${owners.length} file(s): ${owners.slice(0, 5).join(', ')}`;
    if (!strict) {
      console.log(`[obfuscate] warn: ${detail}`);
      continue;
    }
    throw new Error(`[obfuscate] strict artifact check failed: ${detail}`);
  }
  if (manifest && hits.size) {
    try {
      const wasm = files.find(f => f.endsWith('.wasm'));
      if (wasm && typeof WebAssembly.validate === 'function') {
        const bytes = new Uint8Array(fsSync.readFileSync(wasm)).slice(0).buffer;
        if (!WebAssembly.validate(bytes)) throw new Error('sanitized WASM artifact is invalid');
      }
    } catch (err) {
      console.log(`[obfuscate] warn: ${(err as Error).message}`);
    }
  }
}

export function fixRegex(code: string): string {
  code = code.replace(
    /\(\?i:(\w+)\)/g,
    (_, word) =>
      '(?:' +
      word
        .split('')
        .map((c: string) => `[${c.toLowerCase()}${c.toUpperCase()}]`)
        .join('') +
      ')',
  );
  return code.replace(
    /querySelector(All)?\(\s*(["'])((?:(?!\2).)*)\2/g,
    (_full, method, quote, sel) => {
      const fixed = (sel as string).replace(
        /\[(?:\\+)?(\$[A-Za-z0-9_$-]+)\]/g,
        (_attribute, name: string) => `[${name.replace(/\$/g, '\\\\$')}]`,
      );
      return `querySelector${method || ''}(${quote}${fixed}${quote}`;
    },
  );
}

function isScript(filePath: string): boolean {
  return filePath.endsWith('.js') || filePath.endsWith('.mjs');
}

const vocabTokens = manifest ? Object.values(manifest.vocabulary) : [];
const reservedNamesAll = manifest
  ? vocabTokens.map(t => `^\\${escapeRegExp(t.slice(1))}`)
  : ['^\\$veildens', '^\\$veildens\\$', '^\\$veildensController$'];
const reservedStringsAll = manifest
  ? vocabTokens.map(t => `\\${escapeRegExp(t.slice(1))}`)
  : ['\\$veildens', 'veildensController', 'veildens\\$'];

const RESERVED_IDENTIFIERS = new Set([
  'arguments',
  'await',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'debugger',
  'default',
  'delete',
  'do',
  'else',
  'enum',
  'eval',
  'export',
  'extends',
  'false',
  'finally',
  'for',
  'function',
  'if',
  'implements',
  'import',
  'in',
  'instanceof',
  'interface',
  'let',
  'new',
  'null',
  'package',
  'private',
  'protected',
  'public',
  'return',
  'static',
  'super',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'typeof',
  'var',
  'void',
  'while',
  'with',
  'yield',
]);

const base: JavaScriptObfuscator.ObfuscatorOptions = {
  compact: true,
  disableConsoleOutput: false,
  reservedNames: reservedNamesAll,
  reservedStrings: reservedStringsAll,
  debugProtection: false,
  identifierNamesGenerator: 'dictionary',
  identifiersDictionary: [
    'data',
    'item',
    'value',
    'node',
    'entry',
    'key',
    'index',
    'list',
    'map',
    'set',
    'fn',
    'arg',
    'ctx',
    'opt',
    'res',
    'req',
    'tmp',
    'val',
    'cur',
    'next',
    'len',
    'pos',
    'src',
    'dst',
    'buf',
    'out',
    'err',
    'cfg',
    'env',
    'mod',
    'base',
    'body',
    'cell',
    'chunk',
    'code',
    'count',
    'delta',
    'edge',
    'elem',
    'event',
    'field',
    'file',
    'flag',
    'form',
    'func',
    'group',
    'head',
    'host',
    'info',
    'init',
    'input',
    'left',
    'line',
    'link',
    'load',
    'local',
    'lock',
    'log',
    'loop',
    'mask',
    'match',
    'meta',
    'mode',
    'name',
    'obj',
    'offset',
    'page',
    'pair',
    'param',
    'part',
    'path',
    'pick',
    'point',
    'pool',
    'prop',
    'ptr',
    'push',
    'range',
    'rate',
    'ref',
    'ret',
    'right',
    'root',
    'row',
    'run',
    'save',
    'scope',
    'seed',
    'size',
    'slot',
    'sort',
    'span',
    'split',
    'stack',
    'start',
    'state',
    'step',
    'stop',
    'str',
    'sub',
    'sum',
    'tag',
    'task',
    'temp',
    'test',
    'text',
    'time',
    'token',
    'top',
    'total',
    'type',
    'unit',
    'url',
    'use',
    'user',
    'util',
    'view',
    'word',
    'wrap',
    'configuration',
    'environment',
    'descriptor',
    'instruction',
    'transaction',
    'serialization',
    'implementation',
    'initialization',
    'representation',
    'transformation',
    'communication',
    'identification',
    'authentication',
    'synchronization',
    'manipulation',
    'interpretation',
    'specification',
    'registration',
    'notification',
  ]
    .filter((name, index, list) => !RESERVED_IDENTIFIERS.has(name) && list.indexOf(name) === index)
    .map(name => `zz${name}`),
  log: false,
  renameGlobals: false,
  selfDefending: false,
  simplify: true,
  unicodeEscapeSequence: false,
};

const appOpts: JavaScriptObfuscator.ObfuscatorOptions = {
  ...base,
  controlFlowFlattening: true,
  controlFlowFlatteningThreshold: 0.3,
  deadCodeInjection: false,
  numbersToExpressions: true,
  splitStrings: true,
  splitStringsChunkLength: 12,
  stringArray: true,
  stringArrayCallsTransform: true,
  stringArrayCallsTransformThreshold: 0.5,
  stringArrayEncoding: ['base64'],
  stringArrayIndexShift: true,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayWrappersCount: 2,
  stringArrayWrappersChainedCalls: true,
  stringArrayWrappersParametersMaxCount: 3,
  stringArrayWrappersTypes: ['function'],
  stringArrayThreshold: 0.55,
  transformObjectKeys: true,
};

const bigOpts: JavaScriptObfuscator.ObfuscatorOptions = {
  ...base,
  controlFlowFlattening: true,
  controlFlowFlatteningThreshold: 0.05,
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
  return (
    code.includes('codec-v1') ||
    code.includes('codec-v2') ||
    code.includes('codecId') ||
    code.includes('/.{1,2}/g')
  );
}

function serializesInjectedFunctions(code: string): boolean {
  return (
    code.includes('yieldGetInjectScripts:') &&
    code.includes('getWorkerInjectScripts:') &&
    code.includes('.toString()')
  );
}

function pickOpts(
  filePath: string,
  code: string,
): { opts: JavaScriptObfuscator.ObfuscatorOptions; tier: string } {
  if (isCodecScript(code)) return { opts: codecOpts, tier: 'codec' };
  let size = 0;
  try {
    size = fsSync.statSync(filePath).size;
  } catch {}
  if (size > MAX_APP_SIZE) return { opts: bigOpts, tier: 'big' };
  return { opts: appOpts, tier: 'app' };
}

async function main() {
  const allFiles = (await listFiles(distClient, { ignoreErrors: true })).filter(
    f => f.endsWith('.js') || f.endsWith('.mjs') || f.endsWith('.html') || f.endsWith('.wasm'),
  );

  let stripped = 0;

  const stripTasks = allFiles
    .filter(filePath => filePath.endsWith('.wasm'))
    .map(async filePath => {
      const buf = await fs.readFile(filePath);
      const patched = stripArtifactBinary(buf);
      if (patched) {
        await fs.writeFile(filePath, patched);
        stripped++;
      }
    });

  await Promise.all(stripTasks);

  const files = allFiles.filter(isScript);

  const obfuscateTasks = files.map(async filePath => {
    const label = path.relative(distClient, filePath);
    const source = await fs.readFile(filePath, 'utf8');
    if (source.startsWith('/* shell-module */')) {
      const scrubbed = stripArtifactText(source);
      if (scrubbed !== source) {
        await fs.writeFile(filePath, scrubbed, 'utf8');
        stripped++;
        console.log(`[obfuscate] [shell] ${path.relative(distClient, filePath)}`);
      }
      return false;
    }
    const relativePath = label.split(path.sep).join('/');
    const engineDir = manifest?.engineDir.replace(/^\//, '').replace(/\/$/, '');
    const isEngineScript = !!engineDir && relativePath.startsWith(`${engineDir}/`);
    let code = source;
    if (isEngineScript) code = normalizeScramjetMarkers(code);
    const scrubbed = stripArtifactText(code);
    if (scrubbed !== code) stripped++;
    code = fixRegex(scrubbed);

    if (isEngineScript && serializesInjectedFunctions(code)) {
      await fs.writeFile(filePath, code, 'utf8');
      console.log(`[obfuscate] [serialized] ${label}`);
      return true;
    }

    const { opts, tier } = pickOpts(filePath, code);

    try {
      const result = JavaScriptObfuscator.obfuscate(code, opts);
      const output = result.getObfuscatedCode();
      await fs.writeFile(
        filePath,
        isEngineScript ? `(function(){${output}\n}).call(globalThis);` : output,
        'utf8',
      );
      console.log(`[obfuscate] [${tier}] ${label}`);
      return true;
    } catch (err) {
      await fs.writeFile(filePath, code, 'utf8');
      console.log(
        `[obfuscate] skipped ${label} (scrubbed only): ${(err as Error).message.split('\n')[0]}`,
      );
      return false;
    }
  });

  const obfuscateResults = await Promise.all(obfuscateTasks);
  const processed = obfuscateResults.filter(Boolean).length;
  console.log(
    `[obfuscate] scrubbed artifacts in ${stripped} files${manifest ? ` (build ${manifest.buildId}, ${manifest.provider} cover)` : ' (legacy alias, no manifest)'}`,
  );
  console.log(`[obfuscate] ${processed} files processed`);
  assertArtifacts(allFiles);

  const serverFiles = (await listFiles(distServer, { ignoreErrors: true })).filter(f =>
    f.endsWith('.mjs'),
  );
  let serverScrubbed = 0;
  await Promise.all(
    serverFiles.map(async filePath => {
      const code = await fs.readFile(filePath, 'utf8');
      let patched = stripArtifactText(code);
      if (manifest) {
        const stale = '"/sw.js"';
        if (patched.includes(stale))
          patched = patched.replaceAll(stale, JSON.stringify(manifest.sw));
      }
      if (patched !== code) {
        await fs.writeFile(filePath, patched, 'utf8');
        serverScrubbed++;
      }
    }),
  );
  console.log(`[obfuscate] scrubbed artifacts in ${serverScrubbed} server files`);
  assertArtifacts(serverFiles);
}

export { stripArtifactText, stripArtifactBinary, assertArtifacts, scrubBuffer };

const invokedAsScript = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedAsScript) {
  main().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
