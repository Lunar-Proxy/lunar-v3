const makeTheme = (
  bg: string,
  overlay: string,
  surface: string,
  hover: string,
  active: string,
  fg: string,
  muted: string,
  subtle: string,
  accent: string,
  foam: string,
  pine: string,
  love: string,
  gold: string,
  rose: string,
) => ({
  '--color-bg-default': bg,
  '--color-bg-overlay': overlay,
  '--color-bg-surface': surface,
  '--color-bg-hover': hover,
  '--color-bg-active': active,
  '--color-border': hover,
  '--color-text-default': fg,
  '--color-text-muted': muted,
  '--color-text-subtle': subtle,
  '--color-blue': '#89b4fa',
  '--color-iris': accent,
  '--color-foam': foam,
  '--color-pine': pine,
  '--color-love': love,
  '--color-gold': gold,
  '--color-rose': rose,
});

export const themes = {
  mocha: makeTheme(
    '#20191f',
    '#292027',
    '#352832',
    '#44323e',
    '#58404e',
    '#f1e7ed',
    '#c5b2bd',
    '#96818d',
    '#e3a6cb',
    '#a8d5c5',
    '#7eafbd',
    '#e7869a',
    '#e8c080',
    '#d5a3bb',
  ),
  macchiato: makeTheme(
    '#19232e',
    '#202d39',
    '#293a48',
    '#354b5b',
    '#466174',
    '#e6edf1',
    '#b5c7d0',
    '#8299a5',
    '#8fc7d7',
    '#9bd2c2',
    '#76a8d2',
    '#e58292',
    '#e4c17d',
    '#c3a7d8',
  ),
  frappe: makeTheme(
    '#211d2b',
    '#2a2537',
    '#373149',
    '#48405d',
    '#5b5073',
    '#eee9f4',
    '#c3b9d2',
    '#9389a5',
    '#c0a0e5',
    '#91cdbf',
    '#91afd9',
    '#e88991',
    '#e8c27e',
    '#d6a7d2',
  ),
  'rose-pine': makeTheme(
    '#191724',
    '#1f1d2e',
    '#26233a',
    '#2a273f',
    '#3b3754',
    '#e0def4',
    '#a09bb2',
    '#a6a1b8',
    '#c4a7e7',
    '#9ccfd8',
    '#31748f',
    '#eb6f92',
    '#f6c177',
    '#ebbcba',
  ),
  nord: makeTheme(
    '#202832',
    '#27323e',
    '#323f4d',
    '#3e4d5d',
    '#4e6072',
    '#e9eff2',
    '#bbc9d0',
    '#899ba4',
    '#83c4c9',
    '#9dc8b7',
    '#85aecd',
    '#df8490',
    '#e8c77d',
    '#bba7d0',
  ),
  dracula: makeTheme(
    '#201d2b',
    '#292536',
    '#363047',
    '#473d5b',
    '#5b4d72',
    '#f1edf5',
    '#c7bfd2',
    '#958aa4',
    '#c5a0f0',
    '#91d7dc',
    '#89d3a5',
    '#f17d8c',
    '#eed784',
    '#ee9bc3',
  ),
  gruvbox: makeTheme(
    '#211e1a',
    '#29251f',
    '#373129',
    '#473d31',
    '#5b4c3b',
    '#f0e2c5',
    '#cbb895',
    '#98876b',
    '#e2a16d',
    '#a4bd73',
    '#83b5a3',
    '#e87965',
    '#e7bd63',
    '#d99a9f',
  ),
  everforest: makeTheme(
    '#1d2925',
    '#24322d',
    '#303f38',
    '#3d5045',
    '#4d6354',
    '#e5e8d6',
    '#bdc8ad',
    '#899985',
    '#dfa1a4',
    '#a5c77f',
    '#85c3ad',
    '#e68172',
    '#dfc27a',
    '#d3a6be',
  ),
  tokyo: makeTheme(
    '#171b29',
    '#1e2434',
    '#293247',
    '#35415b',
    '#455575',
    '#e1e8f7',
    '#b2bfd9',
    '#8493b0',
    '#b5a4ec',
    '#a8cf83',
    '#79a9e6',
    '#ed8297',
    '#e8bd78',
    '#ed9a75',
  ),
  cherry: makeTheme(
    '#21171b',
    '#2b1d22',
    '#38242a',
    '#4a2d35',
    '#603a44',
    '#f5e8e9',
    '#cbb1b4',
    '#9c7e83',
    '#ed8d9b',
    '#dfb4ad',
    '#bd7180',
    '#f07882',
    '#eac27d',
    '#e9a6b5',
  ),
  ocean: makeTheme(
    '#14232b',
    '#192c35',
    '#203943',
    '#2b4b55',
    '#39616a',
    '#e1eef0',
    '#a9c5c8',
    '#7c9da0',
    '#69c2bc',
    '#9ad9ca',
    '#5b9eae',
    '#e6818b',
    '#e9c47c',
    '#bea5dd',
  ),
  midnight: makeTheme(
    '#171d2b',
    '#1e2636',
    '#293449',
    '#36445d',
    '#485a76',
    '#e5eaf4',
    '#b2bfd2',
    '#8292aa',
    '#91b6ed',
    '#92d1c7',
    '#76a4ce',
    '#e98796',
    '#e8c27e',
    '#c2a9e3',
  ),
} as const;

export type ThemeName = keyof typeof themes;
export type ThemeVariables = Record<string, string>;

export function isThemeName(value: unknown): value is ThemeName {
  return typeof value === 'string' && Object.hasOwn(themes, value);
}

export function themeVariables(name: ThemeName): ThemeVariables {
  return themes[name] as ThemeVariables;
}

export function applyThemeVariables(root: HTMLElement, name: ThemeName): ThemeVariables {
  const variables = themeVariables(name);
  for (const [property, value] of Object.entries(variables)) {
    root.style.setProperty(property, value);
  }
  if (typeof document !== 'undefined' && root === document.documentElement) {
    try {
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', variables['--color-bg-default']);
    } catch {}
  }
  return variables;
}

const NIGHT_THEME: Array<[string, string]> = [
  ['--night-accent', '--color-iris'],
  ['--night-fg', '--color-text-default'],
  ['--night-muted', '--color-text-muted'],
  ['--night-surface', '--color-bg-surface'],
  ['--night-border', '--color-border'],
];

export function syncNightTheme(app: HTMLElement | null, variables?: Record<string, string>): void {
  if (!app) return;
  const computed = getComputedStyle(app);
  const font = computed.fontFamily || 'inherit';
  const read = (name: string): string =>
    variables?.[name] ?? computed.getPropertyValue(name).trim();
  for (const target of [app, document.documentElement]) {
    target.style.setProperty('--night-radius', '0.625rem');
    target.style.setProperty('--night-font', font);
    for (const [nightVariable, sourceVariable] of NIGHT_THEME) {
      const value = read(sourceVariable);
      if (value) target.style.setProperty(nightVariable, value);
    }
  }
}
