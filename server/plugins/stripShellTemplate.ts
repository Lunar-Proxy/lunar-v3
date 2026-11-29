const SHELL_TEMPLATE =
  /<template\b(?=[^>]*\bid=["']browser-shell-template["'])[^>]*>[\s\S]*?<\/template>/i;

export function stripShellTemplate(source: string): string {
  return source.replace(SHELL_TEMPLATE, '');
}

export function stripShellTemplatePlugin() {
  return {
    name: 'lunar-strip-inline-shell',
    enforce: 'pre' as const,
    apply: 'build' as const,
    transform(source: string, id: string) {
      if (!id.replaceAll('\\', '/').endsWith('/src/pages/index.astro')) return null;
      const transformed = stripShellTemplate(source);
      return transformed === source ? null : { code: transformed, map: null };
    },
  };
}
