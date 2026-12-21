import fs from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
import { listFiles } from './files';

const ROOTS = [path.resolve('dist/client'), path.resolve('dist/server')];
const DRY = process.argv.includes('--dry');

const BEFORE_GUARD = /[\w/.:\-_%@$+=&?#]/;
const AFTER_GUARD = /[\w/:\-_%@$+=&?#]/;

function isUrlLike(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.includes('://') ||
    /^(?:\.{0,2}\/|data:|blob:|#|https?:)/i.test(trimmed) ||
    /^[A-Za-z0-9+/_=-]{32,}$/.test(trimmed)
  );
}

function renameWords(text: string): string {
  return text.replace(/\b([Gg]ames?)\b/g, (word, _capture, offset: number, full: string) => {
    const before = full[offset - 1] ?? '';
    const after = full[offset + word.length] ?? '';
    const afterNext = full[offset + word.length + 1] ?? '';
    if (BEFORE_GUARD.test(before)) return word;
    if (AFTER_GUARD.test(after)) return word;
    if (after === '.' && /[A-Za-z0-9]/.test(afterNext)) return word;
    return 'gm4';
  });
}

function renameString(value: string): string {
  if (isUrlLike(value)) return value;
  const trimmed = value.trim();
  if (trimmed === 'games' || trimmed === 'game') return value;
  return renameWords(value);
}

function renameHtml(html: string): string {
  let out = '';
  let index = 0;
  while (index < html.length) {
    if (html[index] === '<') {
      const opening = /^<(script|style)\b/i.exec(html.slice(index));
      if (opening) {
        const close = new RegExp(`</${opening[1]}>`, 'i');
        const match = close.exec(html.slice(index));
        if (match) {
          const end = index + match.index + match[0].length;
          out += html.slice(index, end);
          index = end;
          continue;
        }
      }
      const end = html.indexOf('>', index);
      const tag = end === -1 ? html.slice(index) : html.slice(index, end + 1);
      out += tag.replace(
        /(=\s*)(["'])((?:\\.|(?!\2).)*)\2/g,
        (_match, equals: string, quote: string, value: string) =>
          equals + quote + renameString(value) + quote,
      );
      index = end === -1 ? html.length : end + 1;
      continue;
    }
    const next = html.indexOf('<', index);
    const text = html.slice(index, next === -1 ? html.length : next);
    out += renameWords(text);
    index = next === -1 ? html.length : next;
  }
  return out;
}

function renameValue(value: string): string {
  return /<[a-z!/]/i.test(value) ? renameHtml(value) : renameString(value);
}

type Edit = { start: number; end: number; text: string };

function scriptEdits(source: string, fileName: string): Edit[] {
  const file = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    false,
    ts.ScriptKind.JS,
  );
  const edits: Edit[] = [];

  const pushTemplate = (node: ts.Node) => {
    const start = node.getStart(file);
    const end = node.getEnd();
    const raw = source.slice(start, end);
    const tail =
      node.kind === ts.SyntaxKind.TemplateTail ||
      node.kind === ts.SyntaxKind.NoSubstitutionTemplateLiteral;
    const open = 1;
    const close = tail ? 1 : 2;
    const inner = raw.slice(open, raw.length - close);
    const renamed = renameHtml(inner);
    if (renamed !== inner) {
      edits.push({
        start,
        end,
        text: raw.slice(0, open) + renamed + raw.slice(raw.length - close),
      });
    }
  };

  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node)) {
      const renamed = renameValue(node.text);
      if (renamed !== node.text) {
        edits.push({
          start: node.getStart(file),
          end: node.getEnd(),
          text: JSON.stringify(renamed),
        });
      }
    } else if (
      node.kind === ts.SyntaxKind.TemplateHead ||
      node.kind === ts.SyntaxKind.TemplateMiddle ||
      node.kind === ts.SyntaxKind.TemplateTail ||
      ts.isNoSubstitutionTemplateLiteral(node)
    ) {
      pushTemplate(node);
    }
    ts.forEachChild(node, visit);
  };

  visit(file);
  return edits;
}

function applyEdits(source: string, edits: Edit[]): string {
  let out = source;
  for (const edit of [...edits].sort((a, b) => b.start - a.start)) {
    out = out.slice(0, edit.start) + edit.text + out.slice(edit.end);
  }
  return out;
}

async function main() {
  let changed = 0;
  for (const root of ROOTS) {
    const files = (await listFiles(root, { ignoreErrors: true })).filter(filePath =>
      ['.html', '.js', '.mjs'].includes(path.extname(filePath)),
    );
    await Promise.all(
      files.map(async filePath => {
        const source = await fs.readFile(filePath, 'utf8');
        const content = filePath.endsWith('.html')
          ? renameHtml(source)
          : /[Gg]ames?/.test(source)
            ? applyEdits(source, scriptEdits(source, filePath))
            : source;
        if (content === source) return;
        changed++;
        console.log(`[labels] ${path.relative(process.cwd(), filePath)}`);
        if (DRY) {
          let at = 0;
          while (at < source.length && at < content.length && source[at] === content[at]) at++;
          const from = Math.max(0, at - 100);
          const before = source.slice(from, at + 120).replace(/\n/g, '\\n');
          const after = content.slice(from, at + 120).replace(/\n/g, '\\n');
          console.log(`  - ${before}`);
          console.log(`  + ${after}`);
          return;
        }
        await fs.writeFile(filePath, content, 'utf8');
      }),
    );
  }
  console.log(`[labels] renamed games → gm4 in ${changed} file(s)${DRY ? ' (dry run)' : ''}`);
}

main().catch(error => {
  console.error('[labels] failed:', error);
  process.exitCode = 1;
});
