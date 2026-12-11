// Places Prism can put on the map without coordinates or an internet
// connection: world regions and continents (as bubbles at their centre) and
// US states (filled, by name or two-letter code). Countries need no table:
// Plotly matches country names and ISO-3 codes itself.

// [lat, lon] near the middle of each region's land.
const REGIONS = {
  'africa': [2, 20], 'north africa': [27, 15], 'sub saharan africa': [-5, 22], 'subsaharan africa': [-5, 22],
  'west africa': [11, -2], 'east africa': [0, 37], 'southern africa': [-25, 25], 'central africa': [0, 20],
  'asia': [34, 100], 'east asia': [35, 115], 'south asia': [22, 78], 'southeast asia': [5, 110],
  'central asia': [45, 65], 'west asia': [32, 45], 'asia pacific': [15, 120], 'apac': [15, 120],
  'middle east': [29, 45], 'mena': [27, 30], 'middle east and north africa': [27, 30],
  'europe': [54, 15], 'western europe': [48, 5], 'eastern europe': [52, 30], 'northern europe': [60, 15],
  'southern europe': [42, 13], 'central europe': [50, 15], 'emea': [35, 20],
  'north america': [45, -100], 'central america': [14, -87], 'caribbean': [18, -72],
  'south america': [-15, -60], 'latin america': [-5, -70], 'latam': [-5, -70], 'americas': [15, -85],
  'oceania': [-25, 140], 'australia and oceania': [-25, 140], 'australasia': [-30, 145], 'pacific': [-10, 160],
  'antarctica': [-80, 0], 'arctic': [80, 0],
};

const US_STATES = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT',
  delaware: 'DE', 'district of columbia': 'DC', florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID',
  illinois: 'IL', indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME',
  maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO',
  montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM',
  'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR',
  pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN',
  texas: 'TX', utah: 'UT', vermont: 'VT', virginia: 'VA', washington: 'WA', 'west virginia': 'WV',
  wisconsin: 'WI', wyoming: 'WY',
};
const US_CODES = new Set(Object.values(US_STATES));

const norm = s => String(s ?? '').toLowerCase().replace(/[&]/g, ' and ').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();

export function regionCentre(name) {
  return REGIONS[norm(name)] || null;
}

export function usStateCode(name) {
  const raw = String(name ?? '').trim();
  if (US_CODES.has(raw.toUpperCase()) && raw.length === 2) return raw.toUpperCase();
  return US_STATES[norm(raw)] || null;
}

// What fraction of values each lookup recognises; used to choose a map kind.
export function share(values, fn) {
  const vals = values.filter(v => String(v ?? '').trim() !== '');
  if (!vals.length) return 0;
  return vals.filter(v => fn(v)).length / vals.length;
}
