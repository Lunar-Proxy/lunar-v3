import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { convertHtmlToSvg, convertHtmlToXml } from './svgWrapper';

interface Page {
  route: string;
  svg: string;
  xml: string;
}

const PAGES: Page[] = [{ route: '/', svg: 'index.svg', xml: 'index.xml' }];

const distClient = path.resolve('dist/client');
const entry = path.resolve('dist/server/entry.mjs');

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
        throw new Error(`Rendering ${page.route} failed with ${response.status}`);
      }
      const html = await response.text();

      const svg = convertHtmlToSvg(html);
      const xml = convertHtmlToXml(html);
      const outputs: Array<[string, string | Buffer]> = [
        ['index.html', html],
        [page.svg, svg],
        [page.xml, xml],
        ['index.xhtml', xml],
        ['index.xht', xml],
        ['index.svgz', gzipSync(svg)],
      ];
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
