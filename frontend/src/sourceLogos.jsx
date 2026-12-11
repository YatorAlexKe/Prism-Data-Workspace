import { BRAND_LOGOS } from './brandLogos.js';

// Source logos, drawn on a 24x24 grid and shown on dark glass tiles.
// MySQL, Google Sheets and JSON are their official marks (Simple Icons, CC0).
// Excel has no freely licensed mark (Microsoft asked Simple Icons to remove
// it), so spreadsheets and CSV use the industry's file-type style instead: a
// document with a coloured format band. Image OCR and URL have no brand.
const DOC = 'M6.5 2h8.2L19 6.3V20.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 20.5v-17A1.5 1.5 0 0 1 6.5 2z';
const fileType = (label, band) => (
  <>
    <path d={DOC} fill="#1e2433" stroke="#94a3b8" strokeWidth="1" />
    <path d="M14.7 2v4.3H19" fill="#2a3245" stroke="#94a3b8" strokeWidth="1" strokeLinejoin="round" />
    <rect x="2" y="11.5" width="15" height="7.5" rx="1.6" fill={band} />
    <text x="9.5" y="17.1" textAnchor="middle" fontSize="5.2" fontWeight="800" fill="#fff"
      fontFamily="'DM Sans', system-ui, sans-serif" letterSpacing="0.2">{label}</text>
  </>
);
// Dark-mode variants for marks whose own colour disappears on a dark tile
// (JSON is black; MySQL's blue is very dark). The others keep their own colour.
const ON_DARK = { json: '#f1f5f9', mysql: '#7fb0e0' };
const brand = key => <path d={BRAND_LOGOS[key].path} fill={ON_DARK[key] || BRAND_LOGOS[key].hex} />;

export const LOGOS = {
  mysql: brand('mysql'),
  google_sheets: brand('google_sheets'),
  json: brand('json'),
  excel: fileType('XLSX', '#1d8f52'),
  csv: fileType('CSV', '#0f766e'),
  image: (
    <g fill="none" stroke="#fb7185" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 7V4.5A1.5 1.5 0 0 1 4.5 3H7M17 3h2.5A1.5 1.5 0 0 1 21 4.5V7M21 17v2.5a1.5 1.5 0 0 1-1.5 1.5H17M7 21H4.5A1.5 1.5 0 0 1 3 19.5V17" />
      <rect x="6.5" y="7" width="11" height="10" rx="1.5" />
      <path d="M6.5 15l3.2-3.2 2.4 2.4 1.6-1.6 3.8 3.8" />
      <circle cx="14.5" cy="9.8" r="1" fill="#fb7185" stroke="none" />
    </g>
  ),
  url: (
    <g fill="none" stroke="#a78bfa" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 13.5a4.5 4.5 0 0 0 6.4.3l2.8-2.8a4.5 4.5 0 0 0-6.4-6.4l-1.3 1.3" />
      <path d="M14 10.5a4.5 4.5 0 0 0-6.4-.3l-2.8 2.8a4.5 4.5 0 0 0 6.4 6.4l1.3-1.3" />
    </g>
  ),
};

// Beam colours, from each logo's own colour (lightened to read on the dark surface).
export const BEAM = {
  image: '#fb7185', mysql: '#6ea8de', json: '#e2e8f0', csv: '#2dd4bf',
  excel: '#34d399', google_sheets: '#4ade80', url: '#a78bfa',
};

// The kinds shown with a brand or file-type logo (the rest keep their own icons).
export const LOGO_KINDS = new Set(['mysql', 'google_sheets', 'excel', 'csv']);

// A logo on its dark glass tile, as a standalone SVG (for HTML layouts).
// The tile's colours come from CSS (.lt-bg), so both screens share one look.
export function LogoTile({ kind, size = 40, className = '' }) {
  return (
    <svg className={`logo-tile ${className}`} width={size} height={size} viewBox="-16 -16 32 32" aria-hidden="true">
      <rect x="-15" y="-15" width="30" height="30" rx="8.5" className="lt-bg" />
      <g transform="translate(-9.5 -9.5) scale(0.79)">{LOGOS[kind]}</g>
    </svg>
  );
}
