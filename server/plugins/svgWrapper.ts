import type { Plugin, ResolvedConfig } from 'vite';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { decodeHTML5 } from 'entities';

const XHTML_NS = 'http://www.w3.org/1999/xhtml';
const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';

const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const RAW_TEXT_ELEMENTS = new Set(['script', 'style', 'textarea', 'title']);

const URL_ATTRIBUTES = new Set([
  'src',
  'href',
  'action',
  'poster',
  'data',
  'formaction',
  'xlink:href',
]);

const P_CLOSERS = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'details',
  'div',
  'dl',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hgroup',
  'hr',
  'main',
  'menu',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'table',
  'ul',
]);

const KNOWN_PREFIXES = new Set(['xml', 'xmlns', 'xlink']);

interface ScriptEntry {
  kind: 'inline' | 'external' | 'inert';
  type?: string;
  content?: string;
  src?: string;
  id?: string;
  isModule?: boolean;
}

interface ParsedHtml {
  styles: string[];
  headTags: string[];
  bodyAttrs: string;
  bodyInner: string;
  scripts: ScriptEntry[];
}

export interface ConvertHtmlToSvgOptions {
  rewriteUrls?: boolean;
  xmlDeclaration?: boolean;
}

export interface SvgWrapperPluginOptions {
  subdir?: string;
  include?: RegExp;
  xml?: boolean;
  quiet?: boolean;
}

function decodeEntity(name: string): string | null {
  const source = `&${name};`;
  const decoded = decodeHTML5(source);
  return decoded === source ? null : decoded;
}

function normalizeEntities(text: string): string {
  let out = '';
  let index = 0;

  while (index < text.length) {
    const amp = text.indexOf('&', index);
    if (amp === -1) {
      out += text.slice(index);
      break;
    }
    out += text.slice(index, amp);

    const match = /^&(?:#(\d+)|#x([0-9a-fA-F]+)|([a-zA-Z][a-zA-Z0-9]+));/.exec(text.slice(amp));
    if (!match) {
      out += '&amp;';
      index = amp + 1;
      continue;
    }

    if (match[1]) {
      out += `&#${match[1]};`;
    } else if (match[2]) {
      out += `&#x${match[2]};`;
    } else {
      const decoded = decodeEntity(match[3]);
      out +=
        decoded == null
          ? `&amp;${match[3]};`
          : Array.from(decoded)
              .map(char => `&#${char.codePointAt(0)};`)
              .join('');
    }

    index = amp + match[0].length;
  }

  return out;
}

function escapeXmlText(text: string): string {
  return normalizeEntities(text).replace(/</g, '&lt;').replace(/]]>/g, ']]&gt;');
}

function escapeXmlAttr(value: string): string {
  return normalizeEntities(value)
    .replace(/</g, '&lt;')
    .replace(/"/g, '&quot;')
    .replace(/\r/g, '&#13;')
    .replace(/\n/g, '&#10;')
    .replace(/\t/g, '&#9;');
}

function rewriteUrlAttribute(name: string, value: string): string {
  if (!URL_ATTRIBUTES.has(name.toLowerCase())) return value;
  if (!value.startsWith('/') || value.startsWith('//')) return value;
  return `.${value}`;
}

function fixAttributes(raw: string, rewriteUrls: boolean): string {
  const attributes: string[] = [];
  const seen = new Set<string>();
  const pattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;

  let match: RegExpExecArray | null;
  while ((match = pattern.exec(raw)) !== null) {
    const name = match[1];
    if (!/^[A-Za-z_:][\w.:-]*$/.test(name)) continue;

    const colon = name.indexOf(':');
    if (colon !== -1 && !KNOWN_PREFIXES.has(name.slice(0, colon))) continue;
    if (seen.has(name)) continue;
    seen.add(name);

    let value = match[2] ?? match[3] ?? match[4] ?? '';
    if (rewriteUrls) value = rewriteUrlAttribute(name, value);
    attributes.push(`${name}="${escapeXmlAttr(value)}"`);
  }

  return attributes.length > 0 ? ` ${attributes.join(' ')}` : '';
}

function findTagEnd(source: string, start: number): number {
  let quote = '';
  for (let index = start; index < source.length; index++) {
    const char = source[index];
    if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '>') {
      return index;
    }
  }
  return -1;
}

function cdata(text: string): string {
  return `<![CDATA[${text.replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;
}

function autoCloseFor(tag: string): string[] {
  if (P_CLOSERS.has(tag)) return ['p'];
  switch (tag) {
    case 'li':
      return ['li'];
    case 'dt':
    case 'dd':
      return ['dt', 'dd'];
    case 'option':
      return ['option'];
    case 'optgroup':
      return ['option', 'optgroup'];
    case 'tr':
      return ['tr', 'td', 'th'];
    case 'td':
    case 'th':
      return ['td', 'th'];
    case 'thead':
    case 'tbody':
    case 'tfoot':
      return ['thead', 'tbody', 'tfoot', 'tr', 'td', 'th'];
    case 'a':
      return ['a'];
    case 'button':
      return ['button'];
    default:
      return [];
  }
}

function toXhtml(source: string, rewriteUrls: boolean, neutralizeModuleScripts = false): string {
  let out = '';
  let index = 0;
  const stack: string[] = [];

  const closeTo = (target: string | null): void => {
    if (target === null) return;
    const depth = stack.lastIndexOf(target);
    if (depth === -1) return;
    while (stack.length - 1 >= depth) {
      out += `</${stack.pop()}>`;
    }
  };

  while (index < source.length) {
    const lt = source.indexOf('<', index);
    if (lt === -1) {
      out += escapeXmlText(source.slice(index));
      break;
    }
    out += escapeXmlText(source.slice(index, lt));

    if (source.startsWith('<!--', lt)) {
      const end = source.indexOf('-->', lt + 4);
      index = end === -1 ? source.length : end + 3;
      continue;
    }

    if (source.startsWith('<![CDATA[', lt)) {
      const end = source.indexOf(']]>', lt + 9);
      const body = source.slice(lt + 9, end === -1 ? source.length : end);
      out += cdata(body);
      index = end === -1 ? source.length : end + 3;
      continue;
    }

    if (source[lt + 1] === '!' || source[lt + 1] === '?') {
      const end = source.indexOf('>', lt);
      index = end === -1 ? source.length : end + 1;
      continue;
    }

    const closing = /^<\/([\w:-]+)\s*>/.exec(source.slice(lt));
    if (closing) {
      closeTo(closing[1]);
      index = lt + closing[0].length;
      continue;
    }

    const tagEnd = findTagEnd(source, lt + 1);
    if (tagEnd === -1) {
      out += '&lt;';
      index = lt + 1;
      continue;
    }

    const rawTag = source.slice(lt, tagEnd + 1);
    const tagMatch = /^<([\w:-]+)([\s\S]*?)(\/?)>$/.exec(rawTag);
    if (!tagMatch) {
      out += '&lt;';
      index = lt + 1;
      continue;
    }

    const [, rawName, rawAttrs, selfClose] = tagMatch;
    const tag = rawName.toLowerCase();

    if (!selfClose) {
      for (const closer of autoCloseFor(tag)) {
        if (stack.includes(closer) && stack[stack.length - 1] === closer) {
          out += `</${stack.pop()}>`;
        } else if (stack.includes(closer)) {
          const depth = stack.lastIndexOf(closer);
          while (stack.length - 1 >= depth) out += `</${stack.pop()}>`;
        }
      }
    }

    let attrs = fixAttributes(rawAttrs || '', rewriteUrls);
    if (tag === 'script' && neutralizeModuleScripts) {
      attrs = attrs.replace(/(\stype=")module(")/, '$1text/x-module$2');
    }
    if (tag === 'svg' && !/(?:^|\s)xmlns\s*=/.test(attrs)) {
      attrs += ` xmlns="${SVG_NS}"`;
    }

    if (VOID_ELEMENTS.has(tag)) {
      out += `<${rawName}${attrs} />`;
      index = tagEnd + 1;
      continue;
    }

    out += `<${rawName}${attrs}${selfClose ? ' /' : ''}>`;
    index = tagEnd + 1;

    if (selfClose) continue;
    stack.push(tag);

    if (RAW_TEXT_ELEMENTS.has(tag)) {
      const serializeRaw = (body: string): string => {
        if (body.length === 0) return '';
        if (tag === 'style') {
          const css = stripCssComments(body);
          return cdata(rewriteUrls ? rewriteCssUrls(css) : css);
        }
        return tag === 'script' ? cdata(body) : escapeXmlText(body);
      };
      const closePattern = new RegExp(`</${rawName}\\s*>`, 'i');
      const rest = source.slice(index);
      const close = closePattern.exec(rest);
      if (!close) {
        out += serializeRaw(rest);
        index = source.length;
      } else {
        out += serializeRaw(rest.slice(0, close.index));
        out += `</${rawName}>`;
        index += close.index + close[0].length;
      }
      stack.pop();
    }
  }

  while (stack.length > 0) out += `</${stack.pop()}>`;
  return out;
}

function parseScriptTag(attrs: string, content: string): ScriptEntry | null {
  const attr = (name: string): string | undefined =>
    new RegExp(`(?:^|\\s)${name}=(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
      .exec(attrs)
      ?.slice(1)
      .find(value => value !== undefined);

  const type = (attr('type') || '').toLowerCase();
  const isModule = type === 'module';
  const isExecutable =
    !type || isModule || /^(?:text|application)\/(?:java|ecma)script$/.test(type);

  if (!isExecutable) {
    if (!/^(?:importmap|speculationrules|application\/(?:ld\+)?json|text\/plain)$/.test(type))
      return null;
    return { kind: 'inert', type: type || 'text/plain', id: attr('id') || '', content };
  }

  const src = attr('src');
  if (src) {
    return {
      kind: 'external',
      src,
      isModule,
    };
  }

  return { kind: 'inline', isModule, content: content.trim() };
}

function parseHtml(html: string): ParsedHtml {
  let source = html
    .replace(/<!doctype[^>]*>/i, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<html[^>]*>/i, '')
    .replace(/<\/html\s*>/i, '')
    .replace(/<head[^>]*>/i, '')
    .replace(/<\/head\s*>/i, '')
    .trim();

  const styles: string[] = [];
  const headTags: string[] = [];
  const scripts: ScriptEntry[] = [];

  const bodyMatch = source.match(/<body(\s[^>]*)?>/i);
  let headPart = source;
  let bodyAttrs = '';
  let bodyInner = '';

  if (bodyMatch && bodyMatch.index !== undefined) {
    headPart = source.slice(0, bodyMatch.index);
    bodyAttrs = (bodyMatch[1] || '').trim();
    const afterBody = source.slice(bodyMatch.index + bodyMatch[0].length);
    bodyInner = afterBody.replace(/<\/body\s*>/i, '').trim();
  }

  const collectStyles = (input: string): string =>
    input.replace(/<style(?:\s[^>]*)?>([\s\S]*?)<\/style>/gi, (_full, css) => {
      styles.push(css);
      return '';
    });

  headPart = collectStyles(headPart);
  bodyInner = collectStyles(bodyInner);

  const collectScripts = (input: string): string =>
    input.replace(
      /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi,
      (_full, attrs: string | undefined, content: string) => {
        const script = parseScriptTag(attrs || '', content);
        if (script) scripts.push(script);
        return '';
      },
    );

  headPart = collectScripts(headPart);
  bodyInner = collectScripts(bodyInner);

  const tagPattern = /<([\w-]+)(\s[^>]*)?\/?>/g;
  let match: RegExpExecArray | null;
  while ((match = tagPattern.exec(headPart)) !== null) {
    const tag = match[0];
    const name = match[1].toLowerCase();
    if (name === 'title') {
      const end = headPart.indexOf('</title>', match.index);
      if (end !== -1) headTags.push(headPart.slice(match.index, end + 8));
    } else if (name === 'meta' || name === 'link' || name === 'base') {
      headTags.push(tag);
    }
  }

  return { styles, headTags, bodyAttrs, bodyInner, scripts };
}

const DOCUMENT_SHIM = [
  '(function() {',
  `  var ns = "${XHTML_NS}";`,
  '  var body = document.querySelector("body");',
  '  if (!body) return;',
  '  var head = document.querySelector("head");',
  '  if (!head) { head = document.createElementNS(ns, "head"); body.prepend(head); }',
  '  Object.defineProperty(document, "head", { get: function() { return head; }, configurable: true });',
  '  Object.defineProperty(document, "body", { get: function() { return body; }, set: function() {}, configurable: true });',
  '  try {',
  '    if (typeof HTMLDocument !== "undefined" && typeof XMLDocument !== "undefined" && !(document instanceof HTMLDocument)) {',
  '      if (Object.getPrototypeOf(HTMLDocument.prototype) !== XMLDocument.prototype) Object.setPrototypeOf(HTMLDocument.prototype, XMLDocument.prototype);',
  '      Object.setPrototypeOf(document, HTMLDocument.prototype);',
  '    }',
  '  } catch (e) {}',
  '  document.createElement = function(tag, opts) {',
  '    var node = document.createElementNS(ns, tag, opts);',
  '    Object.defineProperty(node, "tagName", { get: function() { return node.localName.toUpperCase(); }, configurable: true });',
  '    return node;',
  '  };',
  '  var root = document.documentElement;',
  '  if (root && root.namespaceURI === "http://www.w3.org/2000/svg") {',
  '    var append = root.appendChild.bind(root);',
  '    var routed = new WeakSet();',
  '    var virtualTail = false;',
  '    root.appendChild = function(node) {',
  '      virtualTail = node.namespaceURI === ns;',
  '      if (!virtualTail) return append(node);',
  '      routed.add(node);',
  '      return body.appendChild(node);',
  '    };',
  '    var proto = root, last;',
  '    while (proto && !last) { last = Object.getOwnPropertyDescriptor(proto, "lastElementChild"); proto = Object.getPrototypeOf(proto); }',
  '    if (last && last.get) Object.defineProperty(root, "lastElementChild", { configurable: true, get: function() {',
  '      var tail = body.lastElementChild;',
  '      return virtualTail && tail && routed.has(tail) ? tail : last.get.call(root);',
  '    } });',
  '  }',
  '  document.write = function() {',
  '    var parsed = new DOMParser().parseFromString(Array.prototype.join.call(arguments, ""), "text/html");',
  '    function mount(source, target) {',
  '      Array.from(source.childNodes).forEach(function(node) {',
  '        var copy = document.importNode(node, true);',
  '        var scripts = copy.nodeType === 1 ? (copy.localName === "script" ? [copy] : Array.from(copy.querySelectorAll("script"))) : [];',
  '        scripts.forEach(function(old) {',
  '          var active = document.createElement("script"); active.async = false;',
  '          Array.from(old.attributes).forEach(function(attr) { active.setAttribute(attr.name, attr.value); });',
  '          active.textContent = old.textContent;',
  '          if (old === copy) copy = active; else old.replaceWith(active);',
  '        });',
  '        target.appendChild(copy);',
  '      });',
  '    }',
  '    mount(parsed.head, head); mount(parsed.body, body);',
  '  };',
  '  document.writeln = function() { document.write(Array.prototype.join.call(arguments, "") + "\\n"); };',
  '  var elementProto = Element.prototype;',
  '  var innerHtml = Object.getOwnPropertyDescriptor(elementProto, "innerHTML");',
  '  if (innerHtml && innerHtml.set) {',
  '    Object.defineProperty(elementProto, "innerHTML", {',
  '      configurable: true,',
  '      get: innerHtml.get,',
  '      set: function(markup) {',
  '        if (this.namespaceURI !== ns || typeof markup !== "string") return innerHtml.set.call(this, markup);',
  '        var parsed = new DOMParser().parseFromString(markup, "text/html");',
  '        var target = this.localName === "template" && this.content ? this.content : this;',
  '        while (target.firstChild) target.removeChild(target.firstChild);',
  '        var fragment = document.createDocumentFragment();',
  '        Array.from(parsed.body.childNodes).forEach(function(node) { fragment.appendChild(document.importNode(node, true)); });',
  '        target.appendChild(fragment);',
  '      }',
  '    });',
  '  }',
  '  var insertAdjacent = elementProto.insertAdjacentHTML;',
  '  if (insertAdjacent) {',
  '    elementProto.insertAdjacentHTML = function(position, markup) {',
  '      if (this.namespaceURI !== ns || typeof markup !== "string") return insertAdjacent.call(this, position, markup);',
  '      var parsed = new DOMParser().parseFromString(markup, "text/html");',
  '      var fragment = document.createDocumentFragment();',
  '      Array.from(parsed.body.childNodes).forEach(function(node) { fragment.appendChild(document.importNode(node, true)); });',
  '      var where = String(position).toLowerCase();',
  '      if (where === "afterbegin") this.insertBefore(fragment, this.firstChild);',
  '      else if (where === "beforeend") this.appendChild(fragment);',
  '      else if (where === "beforebegin") this.parentNode.insertBefore(fragment, this);',
  '      else if (where === "afterend") this.parentNode.insertBefore(fragment, this.nextSibling);',
  '    };',
  '  }',
  '  var define = function(name, descriptor) {',
  '    if (name in document) return;',
  '    try { Object.defineProperty(document, name, Object.assign({ configurable: true }, descriptor)); } catch (e) {}',
  '  };',
  '  var collection = function(selector) { return function() { return document.querySelectorAll(selector); }; };',
  '  define("images", { get: collection("img") });',
  '  define("embeds", { get: collection("embed") });',
  '  define("plugins", { get: collection("embed") });',
  '  define("links", { get: collection("a[href], area[href]") });',
  '  define("anchors", { get: collection("a[name]") });',
  '  define("forms", { get: collection("form") });',
  '  define("scripts", { get: collection("script") });',
  '  define("scrollingElement", { get: function() { return body; } });',
  '  define("designMode", { get: function() { return "off"; }, set: function() {} });',
  '  define("execCommand", { value: function() { return false; } });',
  '  define("queryCommandSupported", { value: function() { return false; } });',
  '  define("dir", { get: function() { return body.dir || ""; }, set: function(value) { body.dir = value; } });',
  '  try {',
  '    var open = document.open;',
  '    document.open = function() { try { return open.apply(document, arguments); } catch (e) { return document; } };',
  '  } catch (e) {}',
  '  try {',
  '    var close = document.close;',
  '    document.close = function() { try { return close.apply(document, arguments); } catch (e) {} };',
  '  } catch (e) {}',
  '})();',
].join('\n');

const XML_MODULE_FALLBACK = [
  '(function() {',
  '  var list = Array.prototype.slice.call(document.querySelectorAll(\'script[type="text/x-module"]\'));',
  '  if (!list.length) return;',
  '  var chain = Promise.resolve();',
  '  list.forEach(function(old) {',
  '    var src = old.getAttribute("src");',
  '    var code = src ? null : old.textContent;',
  '    var url = src;',
  '    if (!url && code) { try { url = URL.createObjectURL(new Blob([code], { type: "text/javascript" })); } catch (e) {} }',
  '    if (!url) return;',
  '    chain = chain.then(function() {',
  '      return import(url).catch(function(error) { console.error("[xml] module failed", url, error); });',
  '    });',
  '  });',
  '  chain.then(function() { document.dispatchEvent(new Event("DOMContentLoaded")); });',
  '})();',
].join('\n');

function buildScriptSection(scripts: ScriptEntry[], rewriteUrls: boolean): string {
  const parts: string[] = [DOCUMENT_SHIM];

  for (const script of scripts) {
    if (script.kind === 'inline' && !script.isModule && script.content) {
      parts.push(script.content);
    }
  }

  const scriptSrc = (script: ScriptEntry): string =>
    rewriteUrls && script.src ? rewriteUrlAttribute('src', script.src) : (script.src ?? '');

  const classics = scripts.filter(
    (script): script is ScriptEntry & { src: string } =>
      script.kind === 'external' && !!script.src && !script.isModule,
  );
  const modules = scripts.filter(
    (script): script is ScriptEntry =>
      script.isModule === true &&
      ((script.kind === 'external' && !!script.src) ||
        (script.kind === 'inline' && !!script.content)),
  );

  if (classics.length > 0 || modules.length > 0) {
    const lines: string[] = [
      '(function() {',
      `  var ns = "${XHTML_NS}";`,
      '  var d = document;',
      '  var b = d.querySelector("body");',
      '',
      '  function loadModules() {',
    ];

    if (modules.length > 0) {
      lines.push(
        '    var mods = ' +
          JSON.stringify(
            modules.map(script => ({
              src: script.src ? scriptSrc(script) : null,
              code: script.src ? null : script.content,
            })),
          ) +
          ';',
        '    var chain = Promise.resolve();',
        '    mods.forEach(function(m) {',
        '      chain = chain.then(function() {',
        '        var url = m.src;',
        '        if (!url) url = URL.createObjectURL(new Blob([m.code], { type: "text/javascript" }));',
        '        return import(url).catch(function(error) { console.error("[svg] module failed", url, error); });',
        '      });',
        '    });',
        '    chain.then(function() { d.dispatchEvent(new Event("DOMContentLoaded")); });',
      );
    } else {
      lines.push('    d.dispatchEvent(new Event("DOMContentLoaded"));');
    }

    lines.push('  }', '');

    if (classics.length > 0) {
      lines.push(
        '  var srcs = ' + JSON.stringify(classics.map(script => scriptSrc(script))) + ';',
        '  var pending = srcs.length;',
        '  function done() { if (--pending === 0) loadModules(); }',
        '  srcs.forEach(function(u) {',
        '    var s = d.createElementNS(ns, "script");',
        '    s.setAttribute("src", u);',
        '    s.async = false;',
        '    s.onload = done;',
        '    s.onerror = done;',
        '    b.appendChild(s);',
        '  });',
      );
    } else {
      lines.push('  loadModules();');
    }

    lines.push('})();');
    parts.push(lines.join('\n'));
  }

  return parts.join(';\n\n').replace(/]]>/g, ']]]]><![CDATA[>');
}

function rewriteCssUrls(css: string): string {
  return css.replace(
    /url\(\s*(["']?)(\/(?!\/)[^)"']*)\1\s*\)/gi,
    (_full, quote: string, url: string) => `url(${quote}.${url}${quote})`,
  );
}

function stripCssComments(css: string): string {
  let out = '';
  let quote = '';
  let index = 0;

  while (index < css.length) {
    const char = css[index];

    if (quote) {
      out += char;
      if (char === '\\') {
        out += css[index + 1] ?? '';
        index += 2;
        continue;
      }
      if (char === quote) quote = '';
      index++;
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      out += char;
      index++;
      continue;
    }

    if (char === '/' && css[index + 1] === '*') {
      const end = css.indexOf('*/', index + 2);
      index = end === -1 ? css.length : end + 2;
      continue;
    }

    out += char;
    index++;
  }

  return out;
}

export function convertHtmlToSvg(html: string, options: ConvertHtmlToSvgOptions = {}): string {
  const rewriteUrls = options.rewriteUrls ?? true;
  const parsed = parseHtml(html);

  const styleContent = parsed.styles
    .map(css => {
      const cleaned = stripCssComments(css);
      return rewriteUrls ? rewriteCssUrls(cleaned) : cleaned;
    })
    .join('\n');
  const headXhtml = parsed.headTags.map(tag => toXhtml(tag, rewriteUrls)).join('\n      ');
  const bodyXhtml = toXhtml(parsed.bodyInner, rewriteUrls);
  const bodyAttrsXhtml = parsed.bodyAttrs ? fixAttributes(parsed.bodyAttrs, rewriteUrls) : '';

  const scriptContent = buildScriptSection(parsed.scripts, rewriteUrls);
  const inertBlocks = parsed.scripts
    .filter(script => script.kind === 'inert' && script.content)
    .map(
      script =>
        `<script${script.id ? ` id="${escapeXmlAttr(script.id)}"` : ''} type="${script.type || 'text/plain'}">${cdata(
          script.content!,
        )}</script>`,
    )
    .join('\n      ');

  const prolog = (options.xmlDeclaration ?? true) ? '<?xml version="1.0" encoding="UTF-8"?>\n' : '';

  return `${prolog}<svg xmlns="${SVG_NS}" xmlns:xlink="${XLINK_NS}" width="100%" height="100%" style="position: fixed; top: 0; left: 0;">
  <style>${cdata(styleContent)}</style>
  <foreignObject x="0" y="0" width="100%" height="100%">
    <head xmlns="${XHTML_NS}" style="display: none">${headXhtml}</head>
    <body xmlns="${XHTML_NS}"${bodyAttrsXhtml}>
      ${inertBlocks ? inertBlocks + '\n      ' : ''}${bodyXhtml}
    </body>
  </foreignObject>
  <script><![CDATA[
${scriptContent}
  ]]></script>
</svg>`;
}

export function convertHtmlToXml(html: string): string {
  const stripped = html.replace(/<!doctype[^>]*>/i, '').trim();
  const withNamespace = /<html\b/i.test(stripped)
    ? stripped.replace(/<html(\s[^>]*)?>/i, `<html xmlns="${XHTML_NS}"$1>`)
    : `<html xmlns="${XHTML_NS}"><body>${stripped}</body></html>`;

  let serialized = toXhtml(withNamespace, true, true);

  const bootstrap = `<script>${cdata(DOCUMENT_SHIM + '\n' + XML_MODULE_FALLBACK)}</script>`;
  serialized = /<\/body\s*>/i.test(serialized)
    ? serialized.replace(/<\/body\s*>/i, `${bootstrap}</body>`)
    : serialized + bootstrap;

  return `<?xml version="1.0" encoding="UTF-8"?>\n${serialized}`;
}

export function buildRedirectSvg(target: string): string {
  const href = escapeXmlAttr(target);
  const script = `window.location.replace(${JSON.stringify(target)});`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="${SVG_NS}" xmlns:xlink="${XLINK_NS}" width="100%" height="100%" style="position: fixed; top: 0; left: 0;">
  <script type="text/javascript">${cdata(script)}</script>
  <a xlink:href="${href}">
    <text x="12" y="24" font-family="sans-serif" font-size="14">Redirecting…</text>
  </a>
</svg>`;
}

function listHtmlFiles(dir: string, base = dir): string[] {
  if (!existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listHtmlFiles(full, base));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) {
      files.push(relative(base, full));
    }
  }
  return files;
}

export function svgWrapperPlugin(options: SvgWrapperPluginOptions = {}): Plugin {
  let config: ResolvedConfig | undefined;
  const processed = new Set<string>();

  return {
    name: 'lunar-svg-wrapper',
    apply: 'build',
    enforce: 'post',

    configResolved(resolved) {
      config = resolved;
    },

    closeBundle() {
      if (!config) return;
      const outDir = resolve(config.root, config.build.outDir, options.subdir ?? '');
      if (processed.has(outDir)) return;
      processed.add(outDir);
      if (!existsSync(outDir)) return;

      const files = listHtmlFiles(outDir).filter(
        file => !options.include || options.include.test(file.split('\\').join('/')),
      );
      if (files.length === 0) return;

      for (const file of files) {
        const input = resolve(outDir, file);
        try {
          const html = readFileSync(input, 'utf8');
          const svgPath = input.replace(/\.html?$/i, '.svg');
          writeFileSync(svgPath, convertHtmlToSvg(html), 'utf8');
          if (options.xml) {
            writeFileSync(input.replace(/\.html?$/i, '.xml'), convertHtmlToXml(html), 'utf8');
          }
          if (!options.quiet) {
            console.log(
              `\x1b[36m  Generated ${relative(process.cwd(), svgPath)}${options.xml ? ' (+xml)' : ''}\x1b[0m`,
            );
          }
        } catch (error) {
          console.error(`\x1b[31m  Failed to generate SVG for ${file}:\x1b[0m`, error);
        }
      }
    },
  };
}

export function svgRedirectPlugin(fileName: string, target: string): Plugin {
  let config: ResolvedConfig | undefined;
  const written = new Set<string>();

  return {
    name: 'lunar-svg-redirect',
    apply: 'build',
    enforce: 'post',

    configResolved(resolved) {
      config = resolved;
    },

    closeBundle() {
      if (!config) return;
      const outDir = resolve(config.root, config.build.outDir);
      if (written.has(outDir)) return;
      written.add(outDir);
      if (!existsSync(outDir)) return;
      try {
        const output = resolve(outDir, fileName);
        writeFileSync(output, buildRedirectSvg(target), 'utf8');
        console.log(
          `\x1b[36m  Generated ${relative(process.cwd(), output)} redirect -> ${target}\x1b[0m`,
        );
      } catch (error) {
        console.error(`\x1b[31m  Failed to generate ${fileName} redirect:\x1b[0m`, error);
      }
    },
  };
}
