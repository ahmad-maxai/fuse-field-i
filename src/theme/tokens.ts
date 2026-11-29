export type UiTheme = 'dark' | 'light';

export const UI_THEME_STORAGE_KEY = 'fuse-field-i:ui-theme';

export const CLIPMAX_DARK_TOKENS = {
  mainBackground: '#202124',
  floatingSurface: '#303134',
  primarySurface: '#3C4043',
  secondarySurface: '#5F6368',
  primaryForeground: '#E8EAED',
  mutedForeground: 'rgba(232, 234, 237, 0.72)',
  subtleBorder: 'rgba(255, 255, 255, 0.12)',
} as const;

export const CLIPMAX_LIGHT_TOKENS = {
  mainBackground: '#F4F5F6',
  floatingSurface: '#FFFFFF',
  primarySurface: '#E9ECEF',
  secondarySurface: '#DDE1E5',
  primaryForeground: '#202124',
  mutedForeground: '#5F6368',
  subtleBorder: 'rgba(32, 33, 36, 0.12)',
} as const;

export const CLIPMAX_TOKENS = CLIPMAX_DARK_TOKENS;

export type ClipMaxTokenKey = keyof typeof CLIPMAX_DARK_TOKENS;

export function readStoredUiTheme(): UiTheme {
  try {
    const saved = window.localStorage.getItem(UI_THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch {
    // Ignore storage failures in restricted preview contexts
  }
  return 'dark';
}

export function applyUiThemeToDocument(theme: UiTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  root.style.colorScheme = theme;

  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute(
      'content',
      theme === 'light'
        ? CLIPMAX_LIGHT_TOKENS.mainBackground
        : CLIPMAX_DARK_TOKENS.mainBackground,
    );
  }
}
