import fs from 'node:fs/promises';
import path from 'node:path';
import { listFiles } from './files';

const STALE = /function\((\w+)\)\{return"\/"\+\1\}/g;
const REPLACEMENT = 'function(e){try{return new URL(e,document.baseURI).href}catch(_){return e}}';
async function main() {
  if (!process.env.STATIC_BUILD) return;
  const root = path.resolve('dist/client');
  const files = (await listFiles(root, { ignoreErrors: true })).filter(filePath =>
    filePath.endsWith('.js'),
  );
  let patched = 0;
  await Promise.all(
    files.map(async filePath => {
      const source = await fs.readFile(filePath, 'utf8');
      if (!source.includes('return"/"+')) return;
      const content = source.replace(STALE, REPLACEMENT);
      if (content === source) return;
      await fs.writeFile(filePath, content, 'utf8');
      patched++;
    }),
  );
  console.log(`[preload] resolved relative asset URLs in ${patched} file(s)`);
}

main().catch(error => {
  console.error('[preload] failed:', error);
  process.exitCode = 1;
});
