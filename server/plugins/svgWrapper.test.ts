import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { buildRedirectSvg, convertHtmlToSvg, convertHtmlToXml } from './svgWrapper';

const hasXmllint = (() => {
  try {
    execFileSync('xmllint', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

function assertWellFormed(xml: string, label: string): void {
  if (!hasXmllint) return;
  assert.doesNotThrow(
    () => execFileSync('xmllint', ['--noout', '-'], { input: xml }),
    `${label} should be well-formed XML`,
  );
}

const FIXTURE = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Tom &amp; Jerry</title>
  <style>.a::before { content: "<&>"; }</style>
  <script type="module" src="/assets/app.js"></script>
  <script>window.legacy = "/kept";</script>
</head>
<body class="page" data-flag>
  <!-- a comment -- with a double dash -->
  <p>one
  <p>two &nbsp; &copy; &bogus; & raw
  <ul><li>first<li>second</ul>
  <img src="/img/x.png" alt="a > b">
  <input disabled>
  <svg viewBox="0 0 24 24"><path d="M0 0"/></svg>
  <div data-json='{"a": "b > c"}'>quoted</div>
  <script type="importmap">{"imports":{}}</script>
  <script type="module">import "/assets/inline.js";</script>
  <script>if (1 < 2) console.log("inline & classic");</script>
</body>
</html>`;

test('convertHtmlToSvg produces a well-formed, runnable wrapper', () => {
  const svg = convertHtmlToSvg(FIXTURE);
  assertWellFormed(svg, 'svg');

  assert.match(svg, /<foreignObject/);
  assert.match(svg, /xmlns="http:\/\/www.w3.org\/1999\/xhtml"/);
  assert.match(svg, /"\/assets\/app.js"|\.\/assets\/app\.js/);
  assert.doesNotMatch(svg, /&bogus;/);
  assert.match(svg, /&amp;bogus;/);
  assert.match(svg, /<input disabled="" \/>/);
  assert.match(svg, /<img src="\.\/img\/x\.png" alt="a > b" \/>/);
  assert.match(svg, /"code":"import \\"\/assets\/inline\.js\\";"/);
});

test('convertHtmlToSvg can leave root-absolute URLs alone', () => {
  const svg = convertHtmlToSvg(FIXTURE, { rewriteUrls: false });
  assertWellFormed(svg, 'svg');
  assert.match(svg, /\/assets\/app\.js/);
  assert.doesNotMatch(svg, /\.\/assets\/app\.js/);
});

test('convertHtmlToXml serializes the document as XHTML', () => {
  const xml = convertHtmlToXml(FIXTURE);
  assertWellFormed(xml, 'xml');
  assert.match(xml, /<html xmlns="http:\/\/www.w3.org\/1999\/xhtml"/);
  assert.match(xml, /<meta charset="utf-8" \/>/);
  assert.match(xml, /<br \/>|<p>/);
  assert.match(xml, /<script type="text\/x-module" src="\/assets\/app\.js"><\/script>/);
  assert.match(xml, /script\[type=&quot;text\/x-module&quot;\]|script\[type="text\/x-module"\]/);
  assert.match(xml, /<style><!\[CDATA\[/);
});

test('buildRedirectSvg escapes the target', () => {
  const svg = buildRedirectSvg('app/index.svg?x=1&y="2"');
  assertWellFormed(svg, 'redirect svg');
  assert.match(svg, /xlink:href="app\/index\.svg\?x=1&amp;y=&quot;2&quot;"/);
});
