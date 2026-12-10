import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { convertHtmlToSvg, convertHtmlToXml } from './svgWrapper';

interface Page {
  route: string;
  file: string;
  entry: boolean;
}

const distClient = path.resolve('dist/client');
const entry = path.resolve('dist/server/entry.mjs');
const manifestPath = path.resolve('dist/.lunar-build.json');

const aliases: Record<string, string> = existsSync(manifestPath)
  ? (JSON.parse(readFileSync(manifestPath, 'utf8')).routeAliases ?? {})
  : {};

const PAGES: Page[] = [
  { route: '/', file: 'index', entry: true },
  ...Object.values(aliases).map(alias => ({ route: `/${alias}`, file: alias, entry: false })),
];

function relativizeHtml(html: string): string {
  return html
    .replace(
      /\b(src|href|action|poster|data)=(["'])(\/(?!\/)[^"']*)\2/gi,
      (_match, attribute: string, quote: string, url: string) =>
        `${attribute}=${quote}.${url}${quote}`,
    )
    .replace(
      /url\(\s*(["']?)(\/(?!\/)[^)"']*)\1\s*\)/gi,
      (_match, quote: string, url: string) => `url(${quote}.${url}${quote})`,
    );
}

async function renderPages(): Promise<void> {
  if (!existsSync(entry)) {
    console.log('[svg] no server entry, skipping SVG artifacts');
    return;
  }

  const { handler } = await import(pathToFileURL(entry).href);
  const server = createServer((request, response) => {
    handler(request, response, () => {
      response.statusCode = 404;
      response.end('Not found');
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const address = server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('Could not determine the build render port');
    }
    const origin = `http://127.0.0.1:${address.port}`;

    await mkdir(distClient, { recursive: true });

    for (const page of PAGES) {
      const response = await fetch(`${origin}${page.route}`);
      if (!response.ok) {
        console.warn(`[svg] skipping ${page.route} (${response.status})`);
        continue;
      }
      const html = await response.text();

      const outputs: Array<[string, string]> = page.entry
        ? [
            ['index.svg', convertHtmlToSvg(html)],
            ['index.xml', convertHtmlToXml(html)],
          ]
        : [[`${page.file}.html`, relativizeHtml(html)]];
      for (const [name, content] of outputs) {
        await writeFile(path.join(distClient, name), content);
      }
      console.log(
        `[svg] ${outputs.map(([name]) => name).join(', ')} from ${page.route} (${html.length} bytes)`,
      );
    }
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

renderPages().catch(error => {
  console.error('[svg] failed:', error);
  process.exitCode = 1;
});
