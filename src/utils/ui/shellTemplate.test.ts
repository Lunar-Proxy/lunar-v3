import assert from 'node:assert/strict';
import test from 'node:test';
import { extractShellTemplate } from './shellTemplate';

test('extracts shell markup, stylesheet links, and inline head styles', () => {
  const result = extractShellTemplate(
    '<html><head><link href=/_astro/shell.css rel=stylesheet><link rel=modulepreload href=/app.js><style>body{color:red}</style></head><body><template id=build-shell-template><main>Shell</main></template></body></html>',
  );

  assert.deepEqual(result, {
    html: '<main>Shell</main>',
    styles: ['/_astro/shell.css'],
    inlineStyles: ['body{color:red}'],
  });
});

test('adds component stylesheets even when Astro omits them from the page head', () => {
  const result = extractShellTemplate(
    '<template id="build-shell-template"><main>Shell</main></template>',
    [
      {
        href: '/chunks/shell.css',
        content: '.settings-overlay{display:grid}.menu-item{color:red}',
      },
      { href: '/chunks/other.css', content: '.other{color:red}' },
    ],
  );

  assert.deepEqual(result.styles, ['/chunks/shell.css']);
});

test('fails clearly when the prerendered shell template is missing', () => {
  assert.throws(() => extractShellTemplate('<html></html>'), /shell template was not found/i);
});
