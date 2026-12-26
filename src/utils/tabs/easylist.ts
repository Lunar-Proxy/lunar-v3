type FilterRule = {
  regex: RegExp;
  exception: boolean;
  important: boolean;
  host?: string;
  types: Set<string>;
  excludedTypes: Set<string>;
  domains: string[];
  excludedDomains: string[];
  denyAllow: string[];
  thirdParty?: boolean;
  matchCase: boolean;
  literal: string;
};

export type EasyListMatcher = {
  isBlocked(
    url: string | URL,
    options?: { documentUrl?: string | URL | null; destination?: string },
  ): boolean;
  cosmeticCss(hostname: string): string;
  extendedCosmetic(hostname: string): Array<{ selector: string; text: string }>;
};

type ExtendedCosmeticRule = { selector: string; text: string };

type CosmeticRules = {
  generic: Set<string>;
  domain: Map<string, Set<string>>;
  exceptions: Map<string, Set<string>>;
  genericExceptions: Set<string>;
  wildcard: Array<{ pattern: RegExp; selector: string }>;
  wildcardExceptions: Array<{ pattern: RegExp; selector: string }>;
  extended: Map<string, ExtendedCosmeticRule[]>;
  wildcardExtended: Array<{ pattern: RegExp; rule: ExtendedCosmeticRule }>;
  genericDisabled: Set<string>;
  specificDisabled: Set<string>;
  allDisabled: Set<string>;
  wildcardGenericDisabled: RegExp[];
  wildcardSpecificDisabled: RegExp[];
  wildcardAllDisabled: RegExp[];
};

const COSMETIC_CHUNK_SIZE = 200;

function wildcardDomainPattern(domain: string): RegExp {
  const source = domain
    .split('*')
    .map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^(?:.+\\.)?${source}$`, 'i');
}

function addDomainSet(map: Map<string, Set<string>>, domain: string, selector: string): void {
  let set = map.get(domain);
  if (!set) {
    set = new Set();
    map.set(domain, set);
  }
  set.add(selector);
}

function parseCosmeticDomains(raw: string): { include: string[]; exclude: string[] } {
  const include: string[] = [];
  const exclude: string[] = [];
  if (!raw.trim()) return { include, exclude };
  for (const part of raw.split(',')) {
    let domain = part.trim().toLowerCase();
    const negated = domain.startsWith('~');
    if (negated) domain = domain.slice(1);
    if (!domain || !/^[a-z0-9*._-]+$/.test(domain)) continue;
    if (negated) exclude.push(domain);
    else include.push(domain);
  }
  return { include, exclude };
}

function parseCosmeticRule(line: string, rules: CosmeticRules): boolean {
  if (!line || line.startsWith('!') || line.startsWith('[')) return false;
  let rawDomain: string;
  let selector: string;
  let exception = false;
  const exceptionIndex = line.indexOf('#@#');
  if (exceptionIndex !== -1) {
    rawDomain = line.slice(0, exceptionIndex);
    selector = line.slice(exceptionIndex + 3);
    exception = true;
  } else {
    const normalIndex = line.indexOf('##');
    if (normalIndex === -1) return false;
    rawDomain = line.slice(0, normalIndex);
    selector = line.slice(normalIndex + 2);
  }
  selector = selector.trim();
  if (!selector || selector.length > 1000) return false;
  if (/[{}]/.test(selector) || /[\u0000-\u001f\u007f]/.test(selector)) return false;
  if (/:has-text\(|:matches-css|:-abp-|:xpath\(|:upward\(|:remove\(|:style\(/i.test(selector))
    return false;

  const { include, exclude } = parseCosmeticDomains(rawDomain);

  if (exception) {
    if (!include.length && !exclude.length) {
      rules.genericExceptions.add(selector);
      return true;
    }
    for (const domain of [...include, ...exclude]) {
      if (domain.includes('*')) {
        rules.wildcardExceptions.push({ pattern: wildcardDomainPattern(domain), selector });
      } else {
        addDomainSet(rules.exceptions, domain, selector);
      }
    }
    return true;
  }

  if (!include.length) {
    rules.generic.add(selector);
    for (const domain of exclude) addDomainSet(rules.exceptions, domain, selector);
    return true;
  }
  for (const domain of include) {
    if (domain.includes('*')) {
      rules.wildcard.push({ pattern: wildcardDomainPattern(domain), selector });
    } else {
      addDomainSet(rules.domain, domain, selector);
    }
  }
  for (const domain of exclude) addDomainSet(rules.exceptions, domain, selector);
  return true;
}

function hasBalancedGroups(value: string): boolean {
  let parens = 0;
  let brackets = 0;
  for (let index = 0; index < value.length; index++) {
    const char = value[index];
    if (char === '\\') {
      index++;
      continue;
    }
    if (char === '(') parens++;
    else if (char === ')') parens--;
    else if (char === '[') brackets++;
    else if (char === ']') brackets--;
    if (parens < 0 || brackets < 0) return false;
  }
  return parens === 0 && brackets === 0;
}

function splitHasText(selector: string): { selector: string; text: string } | null {
  const marker = ':has-text(';
  let from = 0;
  while (true) {
    const index = selector.indexOf(marker, from);
    if (index === -1) return null;
    const base = selector.slice(0, index);
    if (hasBalancedGroups(base)) {
      let depth = 1;
      let end = index + marker.length;
      for (; end < selector.length && depth > 0; end++) {
        const char = selector[end];
        if (char === '\\') {
          end++;
          continue;
        }
        if (char === '(') depth++;
        else if (char === ')') depth--;
      }
      if (depth !== 0) return null;
      const text = selector.slice(index + marker.length, end - 1).trim();
      if (!base.trim() || !text || selector.slice(end).trim()) return null;
      return { selector: base.trim(), text };
    }
    from = index + marker.length;
  }
}

function addExtendedRule(rules: CosmeticRules, domain: string, rule: ExtendedCosmeticRule): void {
  if (domain.includes('*')) {
    rules.wildcardExtended.push({ pattern: wildcardDomainPattern(domain), rule });
    return;
  }
  const bucket = rules.extended.get(domain) ?? [];
  bucket.push(rule);
  rules.extended.set(domain, bucket);
}

function parseExtendedCosmeticRule(line: string, rules: CosmeticRules): boolean {
  if (!line || line.startsWith('!') || line.startsWith('[')) return false;
  const index = line.indexOf('#?#');
  if (index === -1) return false;
  const rawDomain = line.slice(0, index);
  const selector = line.slice(index + 3).trim();
  if (!selector || selector.length > 1000 || /[{}]/.test(selector)) return false;
  if (/[\u0000-\u001f\u007f]/.test(selector)) return false;

  const { include } = parseCosmeticDomains(rawDomain);
  const hasText = splitHasText(selector);
  if (hasText) {
    if (!include.length) addExtendedRule(rules, '*', hasText);
    for (const domain of include) addExtendedRule(rules, domain, hasText);
    return true;
  }
  if (/:has-text\(|:-abp-|:xpath\(/i.test(selector)) return false;
  if (!include.length) rules.generic.add(selector);
  for (const domain of include) {
    if (domain.includes('*'))
      rules.wildcard.push({ pattern: wildcardDomainPattern(domain), selector });
    else addDomainSet(rules.domain, domain, selector);
  }
  return true;
}

function parseCosmeticOptionRule(line: string, rules: CosmeticRules): boolean {
  const text = line.trim();
  if (!text.startsWith('@@')) return false;
  const dollar = text.lastIndexOf('$');
  if (dollar < 0) return false;
  const options = text
    .slice(dollar + 1)
    .split(',')
    .map(option => option.trim().toLowerCase());
  let all = false;
  let generic = false;
  let specific = false;
  const domains: string[] = [];
  for (const option of options) {
    const [name, value] = option.split('=', 2);
    if (name === 'elemhide' || name === 'ehide') all = true;
    else if (name === 'generichide') generic = true;
    else if (name === 'specifichide' || name === 'shide') specific = true;
    else if (name === 'domain' && value) {
      for (const part of value.split('|')) {
        const domain = part.trim().toLowerCase();
        if (domain) domains.push(domain);
      }
    }
  }
  if (!all && !generic && !specific) return false;

  if (!domains.length) {
    const pattern = text.slice(2, dollar).trim();
    let host = '';
    const strong = /^\|\|([a-z0-9*._-]+)/i.exec(pattern);
    if (strong) host = strong[1].toLowerCase();
    else {
      let raw = pattern.replace(/^\|/, '');
      if (raw.startsWith('://')) raw = `http${raw}`;
      else if (!raw.includes('://')) raw = `http://${raw.replace(/^\/+/, '')}`;
      try {
        host = new URL(raw).hostname.toLowerCase().replace(/\.$/, '');
      } catch {}
    }
    if (host) domains.push(host);
  }
  if (!domains.length) return false;

  for (const domain of domains) {
    const pattern = domain.includes('*') ? wildcardDomainPattern(domain) : null;
    if (all) {
      if (pattern) rules.wildcardAllDisabled.push(pattern);
      else rules.allDisabled.add(domain);
    }
    if (generic) {
      if (pattern) rules.wildcardGenericDisabled.push(pattern);
      else rules.genericDisabled.add(domain);
    }
    if (specific) {
      if (pattern) rules.wildcardSpecificDisabled.push(pattern);
      else rules.specificDisabled.add(domain);
    }
  }
  return true;
}

function buildCosmeticCss(selectors: readonly string[]): string {
  if (!selectors.length) return '';
  let css = '';
  for (let index = 0; index < selectors.length; index += COSMETIC_CHUNK_SIZE) {
    css += `${selectors.slice(index, index + COSMETIC_CHUNK_SIZE).join(',')}{display:none!important}\n`;
  }
  return css;
}

function collectDomainSelectors(
  hostname: string,
  map: Map<string, Set<string>>,
  target: Set<string>,
): void {
  let current = hostname;
  while (current) {
    const bucket = map.get(current);
    if (bucket) {
      for (const selector of bucket) target.add(selector);
    }
    const dot = current.indexOf('.');
    if (dot === -1) break;
    current = current.slice(dot + 1);
  }
}

function hostInDomainSet(hostname: string, set: Set<string>): boolean {
  if (!set.size) return false;
  let current = hostname;
  while (current) {
    if (set.has(current)) return true;
    const dot = current.indexOf('.');
    if (dot === -1) break;
    current = current.slice(dot + 1);
  }
  return false;
}

function matchesWildcard(hostname: string, patterns: readonly RegExp[]): boolean {
  for (const pattern of patterns) if (pattern.test(hostname)) return true;
  return false;
}

const RESOURCE_TYPES = new Set([
  'document',
  'subdocument',
  'stylesheet',
  'script',
  'image',
  'object',
  'xmlhttprequest',
  'xhr',
  'ping',
  'media',
  'font',
  'websocket',
  'other',
  'popup',
]);

const COSMETIC_ONLY_OPTIONS = new Set([
  'elemhide',
  'generichide',
  'specifichide',
  'ehide',
  'shide',
]);

const ACTION_ONLY_OPTIONS = new Set([
  'removeparam',
  'queryprune',
  'csp',
  'redirect',
  'redirect-rule',
  'rewrite',
  'genericblock',
  'header',
  'method',
  'to',
  'from',
  'permissions',
  'uritransform',
  'webrtc',
  'inline-script',
  'inline-font',
  'empty',
  'mp4',
]);

const TYPE_ALIASES: Record<string, string> = {
  doc: 'document',
  frame: 'subdocument',
  xhr: 'xmlhttprequest',
  'object-subrequest': 'object',
};
const MULTIPART_SUFFIXES = new Set([
  'co.uk',
  'org.uk',
  'ac.uk',
  'com.au',
  'net.au',
  'org.au',
  'co.jp',
  'co.nz',
  'com.br',
  'com.cn',
  'com.sg',
  'com.mx',
  'co.in',
]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function patternRegex(pattern: string, matchCase: boolean): RegExp | null {
  if (pattern.length > 2 && pattern.startsWith('/') && pattern.endsWith('/')) {
    try {
      return new RegExp(pattern.slice(1, -1), matchCase ? '' : 'i');
    } catch {
      return null;
    }
  }

  let source = '';
  let rest = pattern;

  if (rest.startsWith('||')) {
    source = '^[a-z][a-z0-9+.-]*:\\/\\/(?:[^/?#]*\\.)?';
    rest = rest.slice(2);
  } else if (rest.startsWith('|')) {
    source = '^';
    rest = rest.slice(1);
  }
  const anchoredEnd = rest.endsWith('|');
  if (anchoredEnd) rest = rest.slice(0, -1);

  for (const char of rest) {
    if (char === '*') source += '.*';
    else if (char === '^') source += '(?:[^a-zA-Z0-9_.%-]|$)';
    else source += escapeRegex(char);
  }
  if (anchoredEnd) source += '$';
  try {
    return new RegExp(source, matchCase ? '' : 'i');
  } catch {
    return null;
  }
}

function longestLiteral(pattern: string, matchCase: boolean): string {
  if (pattern.length > 2 && pattern.startsWith('/') && pattern.endsWith('/')) return '';
  let rest = pattern;
  if (rest.startsWith('||')) rest = rest.slice(2);
  else if (rest.startsWith('|')) rest = rest.slice(1);
  if (rest.endsWith('|')) rest = rest.slice(0, -1);

  let best = '';
  let run = '';
  for (const char of rest) {
    if (char === '*' || char === '^') {
      if (run.length > best.length) best = run;
      run = '';
    } else {
      run += char;
    }
  }
  if (run.length > best.length) best = run;
  return matchCase ? best : best.toLowerCase();
}

function parseRule(line: string): FilterRule | null {
  let text = line.trim();
  if (!text || text.startsWith('!') || text.startsWith('[')) return null;
  if (/(?:##|#@#|#\?#|#\$#|#%#|#\?#)/.test(text)) return null;

  let exception = false;
  if (text.startsWith('@@')) {
    exception = true;
    text = text.slice(2);
  }

  const optionIndex = text.lastIndexOf('$');
  const pattern = optionIndex < 0 ? text : text.slice(0, optionIndex);
  const options = optionIndex < 0 ? [] : text.slice(optionIndex + 1).split(',');
  if (!pattern || options.includes('badfilter')) return null;

  const types = new Set<string>();
  const excludedTypes = new Set<string>();
  const domains: string[] = [];
  const excludedDomains: string[] = [];
  const denyAllow: string[] = [];
  let thirdParty: boolean | undefined;
  let matchCase = false;
  let important = false;
  let hasResourceOption = false;

  for (const rawOption of options) {
    const option = rawOption.trim();
    const negated = option.startsWith('~');
    const name = (negated ? option.slice(1) : option).toLowerCase();
    const typeName = TYPE_ALIASES[name] ?? name;
    if (RESOURCE_TYPES.has(typeName)) {
      hasResourceOption = true;
      (negated ? excludedTypes : types).add(typeName);
    } else if (name === 'third-party' || name === '3p') {
      thirdParty = !negated;
    } else if (name === 'match-case') {
      matchCase = true;
    } else if (name === 'important') {
      important = true;
    } else if (!negated && name.startsWith('domain=')) {
      for (const domain of option.slice(option.indexOf('=') + 1).split('|')) {
        if (domain.startsWith('~')) excludedDomains.push(domain.slice(1).toLowerCase());
        else if (domain) domains.push(domain.toLowerCase());
      }
    } else if (!negated && name.startsWith('denyallow=')) {
      denyAllow.push(
        ...option
          .slice(option.indexOf('=') + 1)
          .split('|')
          .map(domain => domain.toLowerCase())
          .filter(Boolean),
      );
    } else if (
      COSMETIC_ONLY_OPTIONS.has(name.split('=', 1)[0]) ||
      ACTION_ONLY_OPTIONS.has(name.split('=', 1)[0])
    ) {
      return null;
    }
  }

  const hostMatch = pattern.startsWith('||')
    ? /^([a-z0-9.-]+)(?=[/*^|]|$)/i.exec(pattern.slice(2))
    : null;
  const host = hostMatch?.[1]?.toLowerCase();
  const regex = patternRegex(pattern, matchCase);
  if (!regex) return null;

  return {
    regex,
    exception,
    important,
    host,
    types: hasResourceOption ? types : new Set(),
    excludedTypes,
    domains,
    excludedDomains,
    denyAllow,
    thirdParty,
    matchCase,
    literal: longestLiteral(pattern, matchCase),
  };
}

function hostMatches(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

function registrableDomain(host: string): string {
  const labels = host.toLowerCase().split('.').filter(Boolean);
  if (labels.length < 2) return host.toLowerCase();
  const suffix = labels.slice(-2).join('.');
  if (MULTIPART_SUFFIXES.has(suffix) && labels.length >= 3) return labels.slice(-3).join('.');
  return suffix;
}

function destinationMatches(rule: FilterRule, destination: string): boolean {
  const type = destination.toLowerCase();
  const normalized =
    type === 'iframe' || type === 'frame'
      ? 'subdocument'
      : type === '' || type === 'fetch'
        ? 'xmlhttprequest'
        : type;
  if (rule.types.size && !rule.types.has(normalized)) return false;
  if (rule.excludedTypes.has(normalized)) return false;
  return true;
}

function domainMatches(rule: FilterRule, documentHost: string): boolean {
  if (rule.excludedDomains.some(domain => hostMatches(documentHost, domain))) return false;
  if (rule.domains.length && !rule.domains.some(domain => hostMatches(documentHost, domain)))
    return false;
  return true;
}

function partyMatches(rule: FilterRule, requestHost: string, documentHost: string): boolean {
  if (rule.thirdParty === undefined) return true;
  const thirdParty = registrableDomain(requestHost) !== registrableDomain(documentHost);
  return rule.thirdParty === thirdParty;
}

export function compileEasyList(text: string): EasyListMatcher {
  const hostRules = new Map<string, FilterRule[]>();
  const genericRules: FilterRule[] = [];
  const cosmetic: CosmeticRules = {
    generic: new Set(),
    domain: new Map(),
    exceptions: new Map(),
    genericExceptions: new Set(),
    wildcard: [],
    wildcardExceptions: [],
    extended: new Map(),
    wildcardExtended: [],
    genericDisabled: new Set(),
    specificDisabled: new Set(),
    allDisabled: new Set(),
    wildcardGenericDisabled: [],
    wildcardSpecificDisabled: [],
    wildcardAllDisabled: [],
  };

  const lines = text.split(/\r?\n/);
  const disabled = new Set<string>();
  for (const line of lines) {
    const trimmed = line.trim();
    const optionIndex = trimmed.lastIndexOf('$');
    if (optionIndex < 0) continue;
    const options = trimmed.slice(optionIndex + 1).split(',');
    if (!options.includes('badfilter')) continue;
    const rest = options.filter(option => option !== 'badfilter');
    const base = trimmed.slice(0, optionIndex);
    disabled.add(rest.length ? `${base}$${rest.join(',')}` : base);
  }

  for (const line of lines) {
    if (disabled.has(line.trim())) continue;
    if (parseCosmeticOptionRule(line, cosmetic)) continue;
    const rule = parseRule(line);
    if (!rule) {
      if (!parseExtendedCosmeticRule(line, cosmetic)) parseCosmeticRule(line, cosmetic);
      continue;
    }
    if (rule.host) {
      const candidates = hostRules.get(rule.host) ?? [];
      candidates.push(rule);
      hostRules.set(rule.host, candidates);
    } else {
      genericRules.push(rule);
    }
  }

  const gramFrequency = new Map<string, number>();
  for (const rule of genericRules) {
    const literal = rule.literal.toLowerCase();
    const seen = new Set<string>();
    for (let i = 0; i + 4 <= literal.length; i++) {
      const gram = literal.slice(i, i + 4);
      if (seen.has(gram)) continue;
      seen.add(gram);
      gramFrequency.set(gram, (gramFrequency.get(gram) ?? 0) + 1);
    }
  }

  const genericIndex = new Map<string, FilterRule[]>();
  const genericAlways: FilterRule[] = [];
  for (const rule of genericRules) {
    const literal = rule.literal.toLowerCase();
    let bestGram = '';
    let bestFrequency = Infinity;
    for (let i = 0; i + 4 <= literal.length; i++) {
      const gram = literal.slice(i, i + 4);
      const frequency = gramFrequency.get(gram) ?? 0;
      if (frequency < bestFrequency) {
        bestFrequency = frequency;
        bestGram = gram;
      }
    }
    if (!bestGram) {
      genericAlways.push(rule);
      continue;
    }
    const bucket = genericIndex.get(bestGram) ?? [];
    bucket.push(rule);
    genericIndex.set(bestGram, bucket);
  }

  const genericCosmeticSelectors = [...cosmetic.generic].filter(
    selector => !cosmetic.genericExceptions.has(selector),
  );
  const genericCosmeticCss = buildCosmeticCss(genericCosmeticSelectors);
  const cosmeticCache = new Map<string, string>();

  const cosmeticFor = (rawHostname: string): string => {
    const hostname = (rawHostname || '').toLowerCase().replace(/\.$/, '');
    if (!hostname) return '';
    const cached = cosmeticCache.get(hostname);
    if (cached !== undefined) return cached;

    const allDisabled =
      hostInDomainSet(hostname, cosmetic.allDisabled) ||
      matchesWildcard(hostname, cosmetic.wildcardAllDisabled);
    if (allDisabled) {
      cosmeticCache.set(hostname, '');
      return '';
    }
    const genericDisabled =
      hostInDomainSet(hostname, cosmetic.genericDisabled) ||
      matchesWildcard(hostname, cosmetic.wildcardGenericDisabled);
    const specificDisabled =
      hostInDomainSet(hostname, cosmetic.specificDisabled) ||
      matchesWildcard(hostname, cosmetic.wildcardSpecificDisabled);

    const hostExceptions = new Set<string>(cosmetic.genericExceptions);
    collectDomainSelectors(hostname, cosmetic.exceptions, hostExceptions);
    for (const rule of cosmetic.wildcardExceptions) {
      if (rule.pattern.test(hostname)) hostExceptions.add(rule.selector);
    }

    const domainSelectors = new Set<string>();
    if (!specificDisabled) {
      collectDomainSelectors(hostname, cosmetic.domain, domainSelectors);
      for (const rule of cosmetic.wildcard) {
        if (rule.pattern.test(hostname)) domainSelectors.add(rule.selector);
      }
    }

    let css = '';
    if (!genericDisabled) {
      if (hostExceptions.size === 0) {
        css = genericCosmeticCss;
      } else {
        const available: string[] = [];
        for (const selector of genericCosmeticSelectors) {
          if (!hostExceptions.has(selector)) available.push(selector);
        }
        css = buildCosmeticCss(available);
      }
    }
    if (domainSelectors.size) {
      const available: string[] = [];
      for (const selector of domainSelectors) {
        if (!hostExceptions.has(selector)) available.push(selector);
      }
      if (available.length) css += buildCosmeticCss(available);
    }

    if (cosmeticCache.size >= 64) {
      const oldest = cosmeticCache.keys().next().value;
      if (oldest !== undefined) cosmeticCache.delete(oldest);
    }
    cosmeticCache.set(hostname, css);
    return css;
  };

  const extendedFor = (rawHostname: string): ExtendedCosmeticRule[] => {
    const hostname = (rawHostname || '').toLowerCase().replace(/\.$/, '');
    if (!hostname) return [];
    const result: ExtendedCosmeticRule[] = [];
    let current = hostname;
    while (current) {
      const bucket = cosmetic.extended.get(current);
      if (bucket) result.push(...bucket);
      const dot = current.indexOf('.');
      if (dot === -1) break;
      current = current.slice(dot + 1);
    }
    for (const entry of cosmetic.wildcardExtended) {
      if (entry.pattern.test(hostname)) result.push(entry.rule);
    }
    return result;
  };

  const memo = new Map<string, boolean>();
  const MEMO_LIMIT = 1024;

  return {
    cosmeticCss: cosmeticFor,
    extendedCosmetic: extendedFor,
    isBlocked(input, options = {}) {
      let url: URL;
      try {
        url = input instanceof URL ? input : new URL(input);
      } catch {
        return false;
      }

      let documentHost = '';
      try {
        if (options.documentUrl) documentHost = new URL(options.documentUrl).hostname.toLowerCase();
      } catch {}

      const destination = options.destination ?? 'other';
      const key = `${url.href}\n${documentHost}\n${destination}`;
      const cached = memo.get(key);
      if (cached !== undefined) {
        memo.delete(key);
        memo.set(key, cached);
        return cached;
      }

      const href = url.href;
      const lowerHref = href.toLowerCase();
      let matchedBlock = false;
      let matchedImportantBlock = false;
      let matchedException = false;

      const test = (rule: FilterRule): boolean => {
        if (
          !destinationMatches(rule, destination) ||
          (rule.denyAllow.length > 0 &&
            rule.denyAllow.some(domain => hostMatches(url.hostname.toLowerCase(), domain))) ||
          (documentHost && !domainMatches(rule, documentHost)) ||
          (rule.domains.length + rule.excludedDomains.length > 0 && !documentHost) ||
          (rule.thirdParty !== undefined &&
            (!documentHost || !partyMatches(rule, url.hostname, documentHost))) ||
          (rule.literal && !(rule.matchCase ? href : lowerHref).includes(rule.literal)) ||
          !rule.regex.test(href)
        )
          return false;

        if (rule.exception) {
          matchedException = true;
          return false;
        }
        matchedBlock = true;
        if (rule.important) {
          matchedImportantBlock = true;
          return true;
        }
        return false;
      };

      let result: boolean | null = null;
      for (const rule of genericAlways) {
        if (test(rule)) {
          result = true;
          break;
        }
      }
      if (result === null) {
        const seenGrams = new Set<string>();
        for (let i = 0; i + 4 <= lowerHref.length; i++) {
          const gram = lowerHref.slice(i, i + 4);
          if (seenGrams.has(gram)) continue;
          seenGrams.add(gram);
          const bucket = genericIndex.get(gram);
          if (!bucket) continue;
          for (const rule of bucket) {
            if (test(rule)) {
              result = true;
              break;
            }
          }
          if (result !== null) break;
        }
      }
      if (result === null) {
        let host = url.hostname.toLowerCase();
        while (host) {
          for (const rule of hostRules.get(host) ?? []) {
            if (test(rule)) {
              result = true;
              break;
            }
          }
          if (result !== null) break;
          const separator = host.indexOf('.');
          if (separator < 0) break;
          host = host.slice(separator + 1);
        }
      }

      const blocked = result ?? (matchedBlock && (!matchedException || matchedImportantBlock));
      if (memo.size >= MEMO_LIMIT) {
        const oldest = memo.keys().next().value;
        if (oldest !== undefined) memo.delete(oldest);
      }
      memo.set(key, blocked);
      return blocked;
    },
  };
}
