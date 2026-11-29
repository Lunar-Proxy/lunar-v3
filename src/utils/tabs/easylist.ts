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
  let source = '';
  let rest = pattern;
  let anchoredStart = false;
  let anchoredEnd = false;

  if (rest.startsWith('||')) {
    source = '^[a-z][a-z0-9+.-]*:\\/\\/(?:[^/?#]*\\.)?';
    rest = rest.slice(2);
    anchoredStart = true;
  } else if (rest.startsWith('|')) {
    source = '^';
    rest = rest.slice(1);
    anchoredStart = true;
  }
  if (rest.endsWith('|')) {
    rest = rest.slice(0, -1);
    anchoredEnd = true;
  }

  for (const char of rest) {
    if (char === '*') source += '.*';
    else if (char === '^') source += '(?:[^a-zA-Z0-9_.%-]|$)';
    else source += escapeRegex(char);
  }
  if (anchoredEnd) source += '$';
  try {
    return new RegExp(source, matchCase ? '' : 'i');
  } catch {
    return anchoredStart ? null : null;
  }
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
    if (RESOURCE_TYPES.has(name)) {
      hasResourceOption = true;
      (negated ? excludedTypes : types).add(name === 'xhr' ? 'xmlhttprequest' : name);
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
    } else if (COSMETIC_ONLY_OPTIONS.has(name)) {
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

  for (const line of text.split(/\r?\n/)) {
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

      const candidates = new Set(genericRules);
      let host = url.hostname.toLowerCase();
      while (host) {
        for (const rule of hostRules.get(host) ?? []) candidates.add(rule);
        const separator = host.indexOf('.');
        if (separator < 0) break;
        host = host.slice(separator + 1);
      }

      let matchedBlock = false;
      let matchedImportantBlock = false;
      let matchedException = false;
      for (const rule of candidates) {
        if (
          !destinationMatches(rule, options.destination ?? 'other') ||
          (documentHost && !domainMatches(rule, documentHost)) ||
          (rule.domains.length + rule.excludedDomains.length > 0 && !documentHost) ||
          (rule.thirdParty !== undefined &&
            (!documentHost || !partyMatches(rule, url.hostname, documentHost))) ||
          !rule.regex.test(url.href)
        )
          continue;

        if (rule.exception) matchedException = true;
        else {
          matchedBlock = true;
          if (rule.important) matchedImportantBlock = true;
        }
      }

      return matchedBlock && (!matchedException || matchedImportantBlock);
    },
  };
}
