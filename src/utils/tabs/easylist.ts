type FilterRule = {
  regex: RegExp;
  exception: boolean;
  important: boolean;
  host?: string;
  types: Set<string>;
  excludedTypes: Set<string>;
  domains: string[];
  excludedDomains: string[];
  thirdParty?: boolean;
  matchCase: boolean;
  literal: string;
};

export type EasyListMatcher = {
  isBlocked(
    url: string | URL,
    options?: { documentUrl?: string | URL | null; destination?: string },
  ): boolean;
};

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
      excludedDomains.push(
        ...option
          .slice(option.indexOf('=') + 1)
          .split('|')
          .map(domain => domain.toLowerCase()),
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
  const normalized = type === 'iframe' || type === 'frame' ? 'subdocument' : type;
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
    const rule = parseRule(line);
    if (!rule) continue;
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

  const memo = new Map<string, boolean>();
  const MEMO_LIMIT = 1024;

  return {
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
