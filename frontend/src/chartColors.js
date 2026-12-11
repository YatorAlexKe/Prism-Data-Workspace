// Chart colours. The categorical palette is the dataviz reference palette's
// dark steps, checked with its validator against Prism's chart surface
// (#141720): lightness band, chroma, colour-blind separation between
// neighbours (worst ΔE 8.4), normal-vision separation (worst 19.3) and 3:1
// contrast all pass. The ORDER is part of what was validated: assign slots in
// this order and never cycle past the end (a 9th category folds into "Other").
export const SURFACE = '#141720';
export const CATEGORICAL = [
  '#3987e5', // blue
  '#d95926', // orange
  '#199e70', // aqua
  '#c98500', // yellow
  '#d55181', // magenta
  '#0ca30c', // green
  '#9085e9', // violet
  '#e66767', // red
];
export const OTHER = '#4b5068';   // neutral for the folded "Other" slice/bar
export const MAX_CATEGORIES = CATEGORICAL.length;

// Single-colour choices: Prism's own green first, then the validated hues.
export const SWATCHES = ['#4ade80', ...CATEGORICAL];
export const DEFAULT_SINGLE = '#4ade80';

const PREFS_KEY = 'prism:chart-prefs';
const DEFAULT_PREFS = { colorMode: 'single', singleColor: DEFAULT_SINGLE, overrides: {}, showValues: false };

export function loadPrefs() {
  try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') }; }
  catch { return { ...DEFAULT_PREFS }; }
}
export function savePrefs(p) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* private mode */ }
}

function hexToRgb(h) {
  const n = parseInt(h.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
}
// t=0 → a, t=1 → b
export function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex(A.map((v, i) => v + (B[i] - v) * t));
}
export function withAlpha(hex, alpha) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

// One hue, dim → full, for "gradient by value". The dimmest step keeps
// enough of the hue to stay visible on the surface (never below ~45%).
export function gradientColor(base, t) {
  return mix(SURFACE, base, 0.45 + 0.55 * Math.max(0, Math.min(1, t)));
}
