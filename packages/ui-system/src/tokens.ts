/**
 * Design tokens for the UI system. Their CSS custom-property counterparts
 * live in `styles/theme.css` and are loaded by the package entry point.
 */
export const themeClassName = 'tr-theme' as const;

export const colorTokens = {
  canvas: '#D9D5C8',
  paper: '#F7F3E8',
  paperRaised: '#FFFDF7',
  ink: '#1E2923',
  inkMuted: '#536159',
  rule: '#B8B8A8',
  env: '#1F665B',
  envSoft: '#D4E7DF',
  bio: '#8A4434',
  bioSoft: '#F0DDD4',
  focus: '#1C5FA8',
  support: '#2E6B4E',
  contradict: '#9B3B32',
  unknown: '#666A66',
  warning: '#8A5A12',
  danger: '#A33232',
  scrim: 'rgba(18, 28, 23, 0.55)',
} as const;

export const fontTokens = {
  display: '"Noto Serif SC", Georgia, serif',
  body: '"Noto Sans SC", system-ui, sans-serif',
  scientific: '"Noto Serif", Georgia, serif',
} as const;

export const typeTokens = {
  display: { fontSize: '32px', lineHeight: '42px', fontWeight: 600 },
  h1: { fontSize: '26px', lineHeight: '36px', fontWeight: 600 },
  h2: { fontSize: '21px', lineHeight: '30px', fontWeight: 600 },
  h3: { fontSize: '18px', lineHeight: '26px', fontWeight: 600 },
  body: { fontSize: '16px', lineHeight: '25px', fontWeight: 400 },
  label: { fontSize: '14px', lineHeight: '20px', fontWeight: 500 },
  caption: { fontSize: '13px', lineHeight: '18px', fontWeight: 400 },
} as const;

export const spaceTokens = {
  1: '4px',
  2: '8px',
  3: '12px',
  4: '16px',
  5: '24px',
  6: '32px',
  7: '48px',
} as const;

export const controlTokens = {
  minHeight: '44px',
} as const;

export const radiusTokens = {
  control: '6px',
  card: '10px',
  panel: '14px',
} as const;

export const strokeTokens = {
  hairline: '1px',
  focus: '2px',
  focusOffset: '2px',
} as const;

export const elevationTokens = {
  panel: '0 4px 16px rgba(30, 41, 35, 0.12)',
  dialog: '0 12px 36px rgba(30, 41, 35, 0.22)',
} as const;

export const motionTokens = {
  instant: '90ms',
  fast: '160ms',
  base: '240ms',
  slow: '420ms',
  scene: '800ms',
  watch: '10s',
  enterEasing: 'cubic-bezier(.2, .8, .2, 1)',
  exitEasing: 'cubic-bezier(.4, 0, 1, 1)',
} as const;

export const zIndexTokens = {
  base: 0,
  raised: 10,
  sticky: 100,
  overlay: 1000,
  dialog: 1100,
  tooltip: 1200,
} as const;

export const cssVariableNames = {
  color: {
    canvas: '--tr-color-canvas',
    paper: '--tr-color-paper',
    paperRaised: '--tr-color-paper-raised',
    ink: '--tr-color-ink',
    inkMuted: '--tr-color-ink-muted',
    rule: '--tr-color-rule',
    env: '--tr-color-env',
    envSoft: '--tr-color-env-soft',
    bio: '--tr-color-bio',
    bioSoft: '--tr-color-bio-soft',
    focus: '--tr-color-focus',
    support: '--tr-color-support',
    contradict: '--tr-color-contradict',
    unknown: '--tr-color-unknown',
    warning: '--tr-color-warning',
    danger: '--tr-color-danger',
    scrim: '--tr-color-scrim',
  },
  font: {
    display: '--tr-font-display',
    body: '--tr-font-body',
    scientific: '--tr-font-scientific',
  },
  type: {
    display: {
      fontSize: '--tr-type-display-size',
      lineHeight: '--tr-type-display-line-height',
      fontWeight: '--tr-type-display-weight',
    },
    h1: {
      fontSize: '--tr-type-h1-size',
      lineHeight: '--tr-type-h1-line-height',
      fontWeight: '--tr-type-h1-weight',
    },
    h2: {
      fontSize: '--tr-type-h2-size',
      lineHeight: '--tr-type-h2-line-height',
      fontWeight: '--tr-type-h2-weight',
    },
    h3: {
      fontSize: '--tr-type-h3-size',
      lineHeight: '--tr-type-h3-line-height',
      fontWeight: '--tr-type-h3-weight',
    },
    body: {
      fontSize: '--tr-type-body-size',
      lineHeight: '--tr-type-body-line-height',
      fontWeight: '--tr-type-body-weight',
    },
    label: {
      fontSize: '--tr-type-label-size',
      lineHeight: '--tr-type-label-line-height',
      fontWeight: '--tr-type-label-weight',
    },
    caption: {
      fontSize: '--tr-type-caption-size',
      lineHeight: '--tr-type-caption-line-height',
      fontWeight: '--tr-type-caption-weight',
    },
  },
  space: {
    1: '--tr-space-1',
    2: '--tr-space-2',
    3: '--tr-space-3',
    4: '--tr-space-4',
    5: '--tr-space-5',
    6: '--tr-space-6',
    7: '--tr-space-7',
  },
  control: {
    minHeight: '--tr-control-min-height',
  },
  radius: {
    control: '--tr-radius-control',
    card: '--tr-radius-card',
    panel: '--tr-radius-panel',
  },
  stroke: {
    hairline: '--tr-stroke-hairline',
    focus: '--tr-stroke-focus',
    focusOffset: '--tr-stroke-focus-offset',
  },
  elevation: {
    panel: '--tr-elevation-panel',
    dialog: '--tr-elevation-dialog',
  },
  motion: {
    instant: '--tr-motion-instant',
    fast: '--tr-motion-fast',
    base: '--tr-motion-base',
    slow: '--tr-motion-slow',
    scene: '--tr-motion-scene',
    watch: '--tr-motion-watch',
    enterEasing: '--tr-motion-enter-easing',
    exitEasing: '--tr-motion-exit-easing',
  },
  zIndex: {
    base: '--tr-z-base',
    raised: '--tr-z-raised',
    sticky: '--tr-z-sticky',
    overlay: '--tr-z-overlay',
    dialog: '--tr-z-dialog',
    tooltip: '--tr-z-tooltip',
  },
} as const;

export const uiTokens = {
  color: colorTokens,
  font: fontTokens,
  type: typeTokens,
  space: spaceTokens,
  control: controlTokens,
  radius: radiusTokens,
  stroke: strokeTokens,
  elevation: elevationTokens,
  motion: motionTokens,
  zIndex: zIndexTokens,
} as const;

export type ColorToken = keyof typeof colorTokens;
export type TypeToken = keyof typeof typeTokens;
export type SpaceToken = keyof typeof spaceTokens;
export type RadiusToken = keyof typeof radiusTokens;
export type ElevationToken = keyof typeof elevationTokens;
export type MotionToken = keyof typeof motionTokens;
export type ZIndexToken = keyof typeof zIndexTokens;
