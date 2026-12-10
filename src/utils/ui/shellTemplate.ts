export type ShellCssAsset = {
  href: string;
  content: string;
};

export type ShellTemplate = {
  html: string;
  styles: string[];
  inlineStyles: string[];
};

const TEMPLATE =
  /<template\b(?=[^>]*\bid=(?:"|')?app-source(?:"|')?(?:\s|>))[^>]*>([\s\S]*?)<\/template>/i;
const COMPONENT_STYLE_MARKERS = ['.settings-overlay', '.menu-item'];

function attribute(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`\\b${name}=(?:"|')?([^"'\\s>]+)(?:"|')?`, 'i'))?.[1];
}

export function extractShellTemplate(html: string, cssAssets: ShellCssAsset[] = []): ShellTemplate {
  const match = html.match(TEMPLATE);
  if (!match) throw new Error('Build shell template was not found in prerendered page');

  const shellPageWithoutTemplate = html.replace(TEMPLATE, '');
  const styles = new Set<string>();
  for (const [tag] of shellPageWithoutTemplate.matchAll(/<link\b[^>]*>/gi)) {
    if (attribute(tag, 'rel')?.toLowerCase() === 'stylesheet') {
      const href = attribute(tag, 'href');
      if (href) styles.add(href);
    }
  }

  const inlineStyles = Array.from(
    shellPageWithoutTemplate.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi),
    ([, css]) => css.replace(/@import[^;]+;/gi, '').trim(),
  ).filter(Boolean);

  for (const asset of cssAssets) {
    if (COMPONENT_STYLE_MARKERS.some(marker => asset.content.includes(marker))) {
      styles.add(asset.href);
    }
  }

  return { html: match[1], styles: [...styles], inlineStyles };
}
