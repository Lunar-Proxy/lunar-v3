import type { Plugin } from 'vite';
import { Project, Node, SyntaxKind, type PropertyAccessExpression, type StringLiteral } from 'ts-morph';

const TARGETS = [
  'scramjet', 'Scramjet', 'wisp', 'Wisp', 'epoxy', 'Epoxy',
  'libcurl', 'proxy', 'Proxy',
];

const KEEP_PROPS = new Set(['prototype', 'constructor', 'length', 'call', 'apply', 'bind']);

function makeRng(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0;
    return h / 4294967296;
  };
}

function inDeclarationContext(node: Node): boolean {
  let current: Node | undefined = node.getParent();
  while (current) {
    if (
      Node.isImportDeclaration(current) ||
      Node.isExportDeclaration(current) ||
      Node.isImportSpecifier(current) ||
      Node.isExportSpecifier(current) ||
      Node.isInterfaceDeclaration(current) ||
      Node.isTypeAliasDeclaration(current) ||
      Node.isClassDeclaration(current) ||
      Node.isHeritageClause(current) ||
      Node.isDecorator(current)
    ) {
      return true;
    }
    current = current.getParent();
  }
  return false;
}

function inOptionalChain(node: Node): boolean {
  let current: Node | undefined = node;
  while (current) {
    if (
      (Node.isPropertyAccessExpression(current) || Node.isCallExpression(current)) &&
      (current as PropertyAccessExpression).getQuestionDotToken?.()
    ) {
      return true;
    }
    const parent = current.getParent();
    if (!parent || Node.isStatement(parent) || Node.isSourceFile(parent)) return false;
    current = parent;
  }
  return false;
}

function splitStringLiterals(sf: {
  getDescendantsOfKind(kind: SyntaxKind): Node[];
}, rand: () => number): void {
  const nodes = sf.getDescendantsOfKind(SyntaxKind.StringLiteral) as StringLiteral[];
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i]!;
    const raw = node.getLiteralValue();
    const lower = raw.toLowerCase();
    if (!TARGETS.some(t => lower.includes(t.toLowerCase()))) continue;
    const quote = node.getText()[0] ?? '"';
    const splits = 2 + Math.floor(rand() * 3);
    const points = new Set<number>();
    let attempts = 0;
    while (points.size < splits && attempts < 100 && raw.length > 4) {
      points.add(1 + Math.floor(rand() * (raw.length - 2)));
      attempts++;
    }
    const sorted = Array.from(points).sort((a, b) => a - b);
    const parts: string[] = [];
    let last = 0;
    for (const pt of sorted) {
      parts.push(quote + raw.slice(last, pt) + quote);
      last = pt;
    }
    parts.push(quote + raw.slice(last) + quote);
    try {
      node.replaceWithText(parts.join(' + '));
    } catch {}
  }
}

function splitPropertyAccess(sf: {
  getDescendantsOfKind(kind: SyntaxKind): Node[];
}, rand: () => number): void {
  const nodes = sf.getDescendantsOfKind(
    SyntaxKind.PropertyAccessExpression,
  ) as PropertyAccessExpression[];
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i]!;
    if (node.getQuestionDotToken()) continue;
    if (inOptionalChain(node)) continue;
    if (inDeclarationContext(node)) continue;

    const propName = node.getNameNode().getText();
    if (propName.length < 4) continue;
    if (KEEP_PROPS.has(propName)) continue;

    const obj = node.getExpression().getText();
    if (!obj || obj === 'this') continue;
    const mid = 2 + Math.floor(rand() * Math.max(1, propName.length - 3));
    const replacement = `${obj}["${propName.slice(0, mid)}" + "${propName.slice(mid)}"]`;
    try {
      node.replaceWithText(replacement);
    } catch {}
  }
}

export function apocalypseProtoObfuscator(seed: string): Plugin {
  return {
    name: 'lunar:apocalypse-proto',
    enforce: 'pre',
    apply: 'build',

    transform(code, id) {
      const path = id.split('?')[0]!;
      if (path.includes('node_modules')) return;
      if (!/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(path)) return;
      if (/src\/utils\/codec\.ts$/.test(path)) return;
      if (/server\//.test(path) || /\.d\.ts$/.test(path)) return;
      if (path.startsWith('\0') || path.includes('virtual:')) return;

      try {
        const project = new Project({
          useInMemoryFileSystem: true,
          compilerOptions: { allowJs: true, jsx: 2 },
        });
        const sf = project.createSourceFile('__morph__/input.ts', code);

        const rand = makeRng(seed + ':' + path);
        splitStringLiterals(sf, rand);
        splitPropertyAccess(sf, rand);

        const out = sf.getFullText();
        if (out !== code) return { code: out, map: null };
      } catch {
        return;
      }
    },
  };
}
