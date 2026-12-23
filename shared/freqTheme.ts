/**
 * FREQ 1.4.7 shared theme — black, charcoal and faded green.
 * One source for the desktop Studio app, the website and the Android shell.
 * Last.fm-style: dark, dense, flat, no blur and no glow.
 */
export const FREQ_THEME = {
  black: '#080a08',
  bg: '#0b0d0b',
  side: '#0e110e',
  card: '#121612',
  card2: '#171c17',
  hover: '#1d241c',
  border: '#252c24',
  borderStrong: '#384235',
  text: '#e7ece4',
  muted: '#9aa394',
  faint: '#6e776b',
  green: '#8fae7b',
  greenBright: '#adc899',
  greenDim: '#6e8a5e',
  greenDeep: '#2a3725',
  greenInk: '#0b100a',
  rose: '#b58f8f',
} as const;

export const FREQ_THEME_CSS = `
:root {
  color-scheme: dark;
  --fq-black: ${FREQ_THEME.black};
  --fq-bg: ${FREQ_THEME.bg};
  --fq-side: ${FREQ_THEME.side};
  --fq-card: ${FREQ_THEME.card};
  --fq-card-2: ${FREQ_THEME.card2};
  --fq-hover: ${FREQ_THEME.hover};
  --fq-border: ${FREQ_THEME.border};
  --fq-border-strong: ${FREQ_THEME.borderStrong};
  --fq-text: ${FREQ_THEME.text};
  --fq-muted: ${FREQ_THEME.muted};
  --fq-faint: ${FREQ_THEME.faint};
  --fq-green: ${FREQ_THEME.green};
  --fq-green-bright: ${FREQ_THEME.greenBright};
  --fq-green-dim: ${FREQ_THEME.greenDim};
  --fq-green-deep: ${FREQ_THEME.greenDeep};
  --fq-green-ink: ${FREQ_THEME.greenInk};
  --fq-accent: ${FREQ_THEME.green};
  --fq-accent-soft: rgba(143, 174, 123, 0.14);
  --fq-accent-line: rgba(143, 174, 123, 0.42);
  --fq-line: ${FREQ_THEME.border};
  --fq-line-strong: ${FREQ_THEME.borderStrong};
  --fq-line-accent: rgba(143, 174, 123, 0.5);

  /* Desktop Studio legacy token names now resolve to the shared brand. */
  --fq-blue: ${FREQ_THEME.green};
  --fq-blue-bright: ${FREQ_THEME.greenBright};
  --fq-blue-deep: ${FREQ_THEME.greenDeep};
  --fq-orange: ${FREQ_THEME.greenDim};
  --fq-orange-bright: ${FREQ_THEME.green};
  --fq-orange-deep: ${FREQ_THEME.greenDeep};
  --fq-green-token: ${FREQ_THEME.green};
  --fq-red: ${FREQ_THEME.rose};
  --fq-bg-raise: ${FREQ_THEME.card};
  --fq-surface: ${FREQ_THEME.card};
  --fq-surface-2: ${FREQ_THEME.card2};
  --fq-surface-3: ${FREQ_THEME.hover};
  --fq-inset: ${FREQ_THEME.black};
  --fq-text-dim: ${FREQ_THEME.muted};
  --fq-text-faint: ${FREQ_THEME.faint};
  --fq-shadow-1: none;
  --fq-shadow-2: none;
  --fq-shadow-3: none;
  --fq-glow-blue: none;
  --fq-glow-orange: none;
  --fq-focus: 0 0 0 2px ${FREQ_THEME.bg}, 0 0 0 4px ${FREQ_THEME.green};
}

/* Website tw-* legacy names use the same shared values. */
:root {
  --fq-tw-bg: ${FREQ_THEME.black};
  --fq-tw-card: ${FREQ_THEME.card};
  --fq-tw-side: ${FREQ_THEME.side};
  --fq-tw-hover: ${FREQ_THEME.hover};
  --fq-tw-border: ${FREQ_THEME.border};
  --fq-tw-text: ${FREQ_THEME.text};
  --fq-tw-muted: ${FREQ_THEME.muted};
  --fq-tw-accent: ${FREQ_THEME.green};
}

* { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }
html { background: ${FREQ_THEME.black}; }
`;

/** Install (or refresh) the shared CSS variables before the first paint. */
export function installFreqTheme() {
  if (typeof document === 'undefined') return;
  let el = document.getElementById('freq-theme-vars') as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = 'freq-theme-vars';
    (document.head as unknown as { prepend(node: unknown): void }).prepend(el);
  }
  if (el.textContent !== FREQ_THEME_CSS) el.textContent = FREQ_THEME_CSS;
  document.documentElement.classList.add('freq-theme-147');
}
