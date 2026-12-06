export type ErrorPageOptions = {
  address?: string;
  detail?: string;
  vars?: Record<string, string>;
};

export function errorMessage(error: unknown): string {
  const raw =
    typeof error === 'number'
      ? `HTTP ${Math.trunc(error)}`
      : error instanceof Error
        ? error.message
        : String(error || 'Connection failed');
  return raw
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, '[address]')
    .replace(/\s+/g, ' ')
    .slice(0, 320);
}

export function renderErrorPage(
  template: string,
  css: string,
  options: ErrorPageOptions = {},
): string {
  const defaults: Record<string, string> = {
    '--background': '#1e1e2e',
    '--surface': '#313244',
    '--hover': '#45475a',
    '--text': '#cdd6f4',
    '--muted': '#a6adc8',
    '--subtle': '#7f849c',
    '--iris': '#cba6f7',
    '--rose': '#f5c2e7',
    '--font': 'system-ui, sans-serif',
  };
  const vars = { ...defaults, ...(options.vars || {}) };
  const declarations = Object.keys(vars)
    .map(name => `${name}:${String(vars[name]).replace(/[<>{};\r\n]/g, '')}`)
    .join(';');
  const escape = (value: string) =>
    value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  const replacements: Record<string, string> = {
    __ERROR_PAGE_STYLE__: `<style>:root{${declarations}}\n${css}</style>`,
    __ADDRESS__: escape(options.address || 'the requested page'),
    __ERROR__: escape(options.detail || 'Connection failed'),
  };
  return template.replace(
    /__ERROR_PAGE_STYLE__|__ADDRESS__|__ERROR__/g,
    marker => replacements[marker],
  );
}
