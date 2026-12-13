export type ThemeColors = {
  background: string;
  surface: string;
  text: string;
  accent: string;
  spotlight: string;
};

export type Theme = {
  id: string;
  name: string;
  mode: 'light' | 'dark';
  colors: ThemeColors;
};

export type ThemePreferences = {
  revision: number;
  active_theme: string | null;
  custom_themes: Theme[];
};

export const solarizedLight: Theme = {
  id: 'solarized-light', name: 'Solarized Light', mode: 'light',
  colors: { background: '#eee8d5', surface: '#fdf6e3', text: '#073642', accent: '#006a70', spotlight: '#2aa198' },
};

export const monokai: Theme = {
  id: 'monokai', name: 'Monokai', mode: 'dark',
  colors: { background: '#272822', surface: '#2e2f28', text: '#f8f8f2', accent: '#a6e22e', spotlight: '#a6e22e' },
};

export const presetThemes: Theme[] = [
  solarizedLight,
  monokai,
  {
    id: 'nord', name: 'Nord', mode: 'dark',
    colors: { background: '#2e3440', surface: '#3b4252', text: '#eceff4', accent: '#88c0d0', spotlight: '#81a1c1' },
  },
  {
    id: 'solarized-dark', name: 'Solarized Dark', mode: 'dark',
    colors: { background: '#002b36', surface: '#073642', text: '#eee8d5', accent: '#55c9bd', spotlight: '#2aa198' },
  },
];

function luminance(hex: string) {
  const channels = [1, 3, 5].map(offset => {
    const channel = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  });
  return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
}

export function contrast(a: string, b: string) {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + .05) / (Math.min(first, second) + .05);
}

export function accentText(accent: string) {
  return contrast(accent, '#ffffff') > contrast(accent, '#000000') ? '#ffffff' : '#000000';
}

function mix(a: string, b: string, percent: number) {
  return `color-mix(in srgb, ${a} ${percent}%, ${b})`;
}

const customTokens = [
  '--paper', '--surface', '--surface-soft', '--surface-hover', '--text-primary', '--text-secondary',
  '--text-hint', '--border-color', '--border-input', '--accent-color', '--accent-hover', '--accent-surface',
  '--accent-on', '--calendar-shadow-ink', '--hero-ground', '--hero-ink', '--hero-muted',
] as const;

export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle('dark', theme.mode === 'dark');
  root.dataset.theme = theme.id;
  root.style.setProperty('--spotlight-color', theme.colors.spotlight);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.colors.surface);
  for (const token of customTokens) root.style.removeProperty(token);
  if (theme === solarizedLight || theme === monokai) return;

  const { background, surface, text, accent } = theme.colors;
  const values = [
    background, surface, mix(text, surface, 5), mix(text, surface, 11), text, mix(text, surface, 87),
    mix(text, surface, 77), mix(text, surface, 18), mix(text, surface, 43), accent,
    mix(accent, text, 83), mix(accent, surface, 15), accentText(accent),
    text, background, text, mix(text, background, 85),
  ];
  customTokens.forEach((token, index) => root.style.setProperty(token, values[index]));
}
