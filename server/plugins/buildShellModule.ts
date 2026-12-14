import fs from 'node:fs/promises';
import path from 'node:path';
import { extractShellTemplate } from '../../src/utils/ui/shellTemplate';

const clientDir = path.resolve('dist/client');
const candidates = [
  path.join(clientDir, 'shell', 'index.html'),
  path.join(clientDir, 'shell.html'),
];

async function findPage(): Promise<string> {
  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {}
  }
  throw new Error('Prerendered shell page was not found');
}

const pagePath = await findPage();
const html = await fs.readFile(pagePath, 'utf8');

async function listCss(directory: string): Promise<string[]> {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(entry => {
      const filePath = path.join(directory, entry.name);
      return entry.isDirectory()
        ? listCss(filePath)
        : entry.isFile() && entry.name.endsWith('.css')
          ? [filePath]
          : [];
    }),
  );
  return nested.flat();
}

const cssFiles = await Promise.all(
  (await listCss(clientDir)).map(async filePath => ({
    href: `/${path.relative(clientDir, filePath).split(path.sep).join('/')}`,
    content: await fs.readFile(filePath, 'utf8'),
  })),
);
const shell = extractShellTemplate(html, cssFiles);

const CREDIT_NAMES: readonly [string, string][] = [
  ['Scramjet', 'Scr<!-- -->amjet'],
  ['Wisp', 'W<!-- -->isp'],
  ['Epoxy', 'Ep<!-- -->oxy'],
  ['Libcurl', 'Lib<!-- -->curl'],
];
const splitCreditNames = (source: string): string =>
  CREDIT_NAMES.reduce(
    (out, [name, split]) =>
      out
        .replaceAll(`<strong>${name}</strong>`, `<strong>${split}</strong>`)
        .replaceAll(`>${name} (`, `>${split} (`),
    source,
  );

await fs.writeFile(
  path.join(clientDir, 'shell.js'),
  `/* shell-module */\nexport const styles = ${JSON.stringify(shell.styles)};\nexport const inlineStyles = ${JSON.stringify(shell.inlineStyles)};\nexport default ${JSON.stringify(splitCreditNames(shell.html))};\n`,
);
await fs.rm(pagePath, { force: true });
if (pagePath.endsWith(`${path.sep}index.html`)) {
  await fs.rm(path.dirname(pagePath), { recursive: true, force: true });
}
console.log('[shell] generated dist/client/shell.js');
