export const CLIPMAX_TOKENS = {
  mainBackground: '#202124',
  floatingSurface: '#303134',
  primarySurface: '#3C4043',
  secondarySurface: '#5F6368',
  primaryForeground: '#E8EAED',
  subtleBorder: 'rgba(255, 255, 255, 0.12)',
} as const;

export type ClipMaxTokenKey = keyof typeof CLIPMAX_TOKENS;
