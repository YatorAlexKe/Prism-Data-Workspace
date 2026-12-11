import { useEffect, useMemo, useRef, useState } from 'react';
import { loadPlotlyWithMaps } from '../plotly.js';
import { SURFACE, SWATCHES, mix } from '../chartColors.js';
import { regionCentre, usStateCode, share } from '../mapPlaces.js';
import { humanize } from './ResultTable.jsx';

// Map of a result. Works out for itself what can be placed (coordinates,
// countries, US states, world regions) and lets the user switch between
// them, choose the measure, the colour and the projection — including a 3D
// globe that can spin. Everything ships with the app, so it works offline.

const TEXT = '#e2e8f0', MUTED = '#8b93a7';
const FONT = "'DM Sans', system-ui, sans-serif";
const PREFS_KEY = 'prism:map-prefs';
const DEFAULT_PREFS = { color: '#4ade80', projection: 'natural earth' };
const PROJECTIONS = [
  { id: 'natural earth', label: 'World' },
  { id: 'orthographic', label: 'Globe' },
  { id: 'equirectangular', label: 'Flat' },
];
const MODE_LABELS = { points: 'Points', countries: 'Countries', states: 'US states', regions: 'Regions' };

const LAT = /^(lat|latitude)$/i, LON = /^(lon|lng|long|longitude)$/i;
const NOT_A_MEASURE = /(^|_)(id|ids|year|yr|zip|postal|code|phone|lat|latitude|lon|lng|long|longitude)($|_)/i;
// Best name for a point, most specific first (a city beats its region).
const LABEL_ORDER = [/name/i, /city|town/i, /store|site|place|location|branch/i, /country/i, /state|province/i, /region/i];

const num = v => {
  if (typeof v === 'number') return v;
  const n = Number(String(v ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : NaN;
};
const isNumeric = (rows, c) => rows.some(r => !Number.isNaN(num(r[c])))
  && rows.every(r => r[c] === '' || r[c] == null || !Number.isNaN(num(r[c])));
const compact = n => Number.isFinite(n)
  ? Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n) : '';
const full = n => Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 2 }) : '';

function loadPrefs() {
  try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') }; }
  catch { return { ...DEFAULT_PREFS }; }
}

// One hue from dim to bright. The dimmest step stays clearly brighter than
// the land so low values never disappear into the map.
const rampFor = c => [[0, mix(SURFACE, c, 0.38)], [0.5, mix(SURFACE, c, 0.7)], [1, mix(c, '#ffffff', 0.18)]];
const rampAt = (c, t) => t < 0.5
  ? mix(mix(SURFACE, c, 0.38), mix(SURFACE, c, 0.7), t * 2)
  : mix(mix(SURFACE, c, 0.7), mix(c, '#ffffff', 0.18), (t - 0.5) * 2);

export default function ResultMap({ result }) {
  const rows = result?.rows || [];
  const cols = useMemo(() => (result?.columns || []).map(c => c.name || c), [result]);

  // What this result can be mapped by.
  const geo = useMemo(() => {
    const latCol = cols.find(c => LAT.test(c) && isNumeric(rows, c));
    const lonCol = cols.find(c => LON.test(c) && isNumeric(rows, c));
    const countryCol = cols.find(c => /country|nation/i.test(c));
    const stateCol = cols.find(c => /state|province/i.test(c) && share(rows.map(r => r[c]), usStateCode) >= 0.6);
    const regionCol = cols.find(c => /region|continent|area|zone|territor|market/i.test(c)
      && share(rows.map(r => r[c]), regionCentre) >= 0.6);
    const modes = [];
    if (latCol && lonCol) modes.push('points');
    if (countryCol) modes.push('countries');
    if (stateCol) modes.push('states');
    if (regionCol) modes.push('regions');
    return { latCol, lonCol, countryCol, stateCol, regionCol, modes };
  }, [cols, rows]);

  const measures = useMemo(() => cols.filter(c => !NOT_A_MEASURE.test(c) && isNumeric(rows, c)), [cols, rows]);

  const [mode, setMode] = useState(geo.modes[0]);
  const [metric, setMetric] = useState(measures[0] || '__count');
  const [agg, setAgg] = useState('sum');
  const [prefs, setPrefsState] = useState(loadPrefs);
  const [spin, setSpin] = useState(false);
  const [isFull, setFull] = useState(false);
  const plotRef = useRef(null);
  // Where the user turned and zoomed the globe; kept across redraws.
  // zoom is relative to the starting size (1 = as first shown).
  const rotation = useRef({ lon: 10, lat: 15, zoom: 1 });
  const keyShapeRef = useRef(null);

  const setPrefs = patch => setPrefsState(p => {
    const next = { ...p, ...patch };
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    return next;
  });

  const metricLabel = metric === '__count' ? 'Rows'
    : mode === 'points' ? humanize(metric)
      : `${agg === 'avg' ? 'Average' : 'Total'} ${humanize(metric).toLowerCase()}`;
  const projection = mode === 'states' ? 'albers usa' : prefs.projection;
  const globe = projection === 'orthographic';

  // Places to draw: [{label, value, lat?, lon?, loc?}] plus rows that couldn't be placed.
  const { places, unplaced } = useMemo(() => {
    if (!mode) return { places: [], unplaced: 0 };
    const value = r => metric === '__count' ? 1 : num(r[metric]);
    if (mode === 'points') {
      const candidates = cols.filter(c => c !== geo.latCol && c !== geo.lonCol && !isNumeric(rows, c));
      const labelCol = LABEL_ORDER.map(re => candidates.find(c => re.test(c))).find(Boolean) || candidates[0];
      let skipped = 0;
      const out = [];
      rows.forEach(r => {
        const lat = num(r[geo.latCol]), lon = num(r[geo.lonCol]);
        if (Number.isNaN(lat) || Number.isNaN(lon)) { skipped++; return; }   // keep lat and lon together
        out.push({ label: labelCol ? String(r[labelCol]) : `${lat}, ${lon}`, value: value(r) || 0, lat, lon });
      });
      return { places: out, unplaced: skipped };
    }
    const col = mode === 'countries' ? geo.countryCol : mode === 'states' ? geo.stateCol : geo.regionCol;
    const groups = new Map();
    let skipped = 0;
    rows.forEach(r => {
      const name = String(r[col] ?? '').trim();
      const key = mode === 'states' ? usStateCode(name) : mode === 'regions' ? (regionCentre(name) ? name : null) : name;
      if (!key) { skipped++; return; }
      const g = groups.get(key) || { label: name, sum: 0, n: 0 };
      const v = value(r);
      if (!Number.isNaN(v)) { g.sum += v; g.n += 1; }
      groups.set(key, g);
    });
    const out = [...groups.entries()].map(([key, g]) => {
      const p = { label: g.label, value: agg === 'avg' && metric !== '__count' ? (g.n ? g.sum / g.n : 0) : g.sum, loc: key };
      if (mode === 'regions') [p.lat, p.lon] = regionCentre(key);
      return p;
    });
    return { places: out, unplaced: skipped };
  }, [mode, metric, agg, rows, cols, geo]);

  const top = useMemo(() => [...places].sort((a, b) => b.value - a.value).slice(0, 5), [places]);
  // The map sizes itself to the width it has, so the world fills the box.
  const boxRef = useRef(null);
  const [boxWidth, setBoxWidth] = useState(900);
  useEffect(() => {
    if (!boxRef.current) return;
    const ro = new ResizeObserver(([e]) => setBoxWidth(Math.round(e.contentRect.width)));
    ro.observe(boxRef.current);
    return () => ro.disconnect();
  }, []);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const height = isFull ? Math.max(460, window.innerHeight - 250)
    : Math.round(globe ? clamp(boxWidth * 0.7, 380, 620) : clamp(boxWidth * 0.5, 320, 560));
  // Plotly clips a globe to a square the size of the unzoomed globe, so a
  // zoomed globe got cut at the sides even with room to spare. The globe is
  // drawn in a square as wide as the box instead (top and bottom hidden by
  // the box) and starts zoomed out to look the same size, so zooming in can
  // use the full width.
  const figHeight = globe ? Math.max(height, boxWidth) : height;

  // Draw.
  useEffect(() => {
    if (!mode || !places.length) return;
    let stale = false;
    loadPlotlyWithMaps().then(Plotly => {
      if (stale || !plotRef.current) return;
      const { data, layout } = buildMap({ mode, places, color: prefs.color, projection, metricLabel, height: figHeight, visibleHeight: height, width: boxWidth, isFull, rotation: rotation.current });
      // Plotly can't turn a colour key between upright and horizontal in an
      // in-place update (the map vanished), so redraw from scratch when it flips.
      const keyShape = data[0].colorbar?.orientation || data[0].marker?.colorbar?.orientation;
      const draw = keyShape !== keyShapeRef.current ? Plotly.newPlot : Plotly.react;
      keyShapeRef.current = keyShape;
      draw(plotRef.current, data, layout, { displayModeBar: false, scrollZoom: true });
      // Remember where the user dragged and zoomed the globe, so redraws don't snap back.
      const baseScale = layout.geo.projection.scale ? layout.geo.projection.scale / (rotation.current.zoom || 1) : null;
      plotRef.current.removeAllListeners?.('plotly_relayout');
      plotRef.current.on?.('plotly_relayout', ev => {
        const lon = ev['geo.projection.rotation.lon'], lat = ev['geo.projection.rotation.lat'];
        const scale = ev['geo.projection.scale'];
        if (lon !== undefined) rotation.current.lon = lon;
        if (lat !== undefined) rotation.current.lat = lat;
        if (scale !== undefined && baseScale) rotation.current.zoom = scale / baseScale;
      });
    });
    return () => { stale = true; };
  }, [mode, places, prefs.color, projection, metricLabel, height, figHeight, boxWidth, isFull]);

  // Spin the globe slowly. Stops when the projection changes or the map closes.
  useEffect(() => {
    if (!spin || !globe) return;
    let alive = true, busy = false;
    const id = setInterval(() => {
      if (!alive || busy || !plotRef.current) return;
      busy = true;
      rotation.current.lon = ((rotation.current.lon + 1.5 + 180) % 360) - 180;
      loadPlotlyWithMaps().then(P => P.relayout(plotRef.current, { 'geo.projection.rotation.lon': rotation.current.lon }))
        .finally(() => { busy = false; });
    }, 60);
    return () => { alive = false; clearInterval(id); };
  }, [spin, globe]);

  useEffect(() => {
    if (!isFull) return;
    const onKey = e => { if (e.key === 'Escape') setFull(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isFull]);

  // Turn the globe to face a place.
  const focus = p => {
    if (!globe || p.lat === undefined) return;
    setSpin(false);
    rotation.current = { lon: p.lon, lat: Math.max(-60, Math.min(60, p.lat)) };
    loadPlotlyWithMaps().then(P => P.relayout(plotRef.current, {
      'geo.projection.rotation.lon': rotation.current.lon, 'geo.projection.rotation.lat': rotation.current.lat,
    }));
  };

  const downloadPng = () => loadPlotlyWithMaps().then(P => P.downloadImage(plotRef.current, {
    format: 'png', width: 1600, height: 1000, scale: 1, filename: `prism_map_${new Date().toISOString().slice(0, 10)}`,
  }));

  if (!rows.length) {
    return <div className="empty-state"><div className="empty-icon">🗺️</div><div className="empty-text">No data to map</div></div>;
  }
  if (!mode) {
    return (
      <div className="empty-state">
        <div className="empty-icon">🗺️</div>
        <div className="empty-text">
          These places can't be put on the map without coordinates.
          Add latitude and longitude columns, or ask by country, US state or world region.
        </div>
      </div>
    );
  }

  return (
    <div className={`chart-shell${isFull ? ' chart-full' : ''}`}>
      <div className="chart-toolbar">
        <div className="map-toolbar-left">
          {geo.modes.length > 1 && (
            <div className="seg" role="group" aria-label="Map by">
              {geo.modes.map(m => (
                <button key={m} className={mode === m ? 'on' : ''} aria-pressed={mode === m} onClick={() => setMode(m)}>
                  {MODE_LABELS[m]}
                </button>
              ))}
            </div>
          )}
          {mode !== 'states' && (
            <div className="seg" role="group" aria-label="Projection">
              {PROJECTIONS.map(p => (
                <button key={p.id} className={prefs.projection === p.id ? 'on' : ''} aria-pressed={prefs.projection === p.id}
                  onClick={() => { setPrefs({ projection: p.id }); if (p.id !== 'orthographic') setSpin(false); }}>
                  {p.label}
                </button>
              ))}
            </div>
          )}
          {globe && (
            <button className={`chart-icon-btn${spin ? ' on' : ''}`} onClick={() => setSpin(s => !s)} title="Rotate the globe">
              {spin ? '⏸ Stop' : '⟳ Spin'}
            </button>
          )}
        </div>
        <div className="chart-actions">
          <button className="chart-icon-btn" onClick={downloadPng} title="Download as PNG">↓ PNG</button>
          <button className="chart-icon-btn" onClick={() => setFull(f => !f)} title={isFull ? 'Exit fullscreen (Esc)' : 'Fullscreen'}>
            {isFull ? '✕ Close' : '⛶ Fullscreen'}
          </button>
        </div>
      </div>

      <div className="chart-controls2">
        <label className="cc">
          <span>Measure</span>
          <select value={metric} onChange={e => setMetric(e.target.value)}>
            {measures.map(c => <option key={c} value={c}>{humanize(c)}</option>)}
            <option value="__count">Number of rows</option>
          </select>
        </label>
        {mode !== 'points' && metric !== '__count' && (
          <label className="cc">
            <span>Combine</span>
            <select value={agg} onChange={e => setAgg(e.target.value)}>
              <option value="sum">Sum</option>
              <option value="avg">Average</option>
            </select>
          </label>
        )}
        <div className="chart-colors">
          <span className="cc-label">Colour</span>
          <div className="swatches" role="group" aria-label="Map colour">
            {SWATCHES.map(c => (
              <button key={c} className={`swatch${prefs.color === c ? ' on' : ''}`} style={{ background: c }}
                onClick={() => setPrefs({ color: c })} aria-label={`Colour ${c}`} title={c} />
            ))}
            <label className="swatch swatch-custom" title="Any colour">
              <input type="color" value={prefs.color} onChange={e => setPrefs({ color: e.target.value })} />
              <span>+</span>
            </label>
          </div>
        </div>
      </div>

      <div className="map-body">
        <div className="chart-plot map-plot" ref={boxRef} style={{ height: height + 14 }}>
          <div ref={plotRef} style={{ height: figHeight, marginTop: -(figHeight - height) / 2 }} />
          {globe && <div className="map-hint">Drag to turn · scroll to zoom</div>}
        </div>

        {top.length > 1 && (
          <div className="map-top">
            <div className="map-top-title">Top {top.length} by {metricLabel.toLowerCase()}</div>
            {top.map((p, i) => (
              <button key={p.label + i} className={`map-top-row${globe && p.lat !== undefined ? ' clickable' : ''}`}
                onClick={() => focus(p)} title={globe && p.lat !== undefined ? 'Turn the globe here' : undefined}>
                <span className="map-top-rank">{i + 1}</span>
                <span className="map-top-main">
                  <span className="map-top-label">{p.label}</span>
                  <span className="map-top-bar">
                    <i style={{ width: `${top[0].value ? Math.max(4, (p.value / top[0].value) * 100) : 0}%`,
                      background: rampAt(prefs.color, top[0].value ? p.value / top[0].value : 0) }} />
                  </span>
                </span>
                <span className="map-top-val" title={full(p.value)}>{compact(p.value)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="map-foot">
        {places.length.toLocaleString()} {mode === 'points' ? 'points' : 'places'}
        {unplaced > 0 && <> · {unplaced.toLocaleString()} {unplaced === 1 ? 'row' : 'rows'} couldn't be placed</>}
        {mode === 'countries' && ' · countries matched by name or ISO-3 code'}
      </div>
    </div>
  );
}

function buildMap({ mode, places, color, projection, metricLabel, height, visibleHeight, width, isFull, rotation }) {
  const globe = projection === 'orthographic';
  const values = places.map(p => p.value);
  const maxAbs = Math.max(...values.map(v => Math.abs(v)), 1e-9);
  // A horizontal key centred under the map: it stays next to the map whatever
  // its shape (a wide flat map or a round globe) and whatever the window size.
  // On the globe the figure is taller than what's shown, so the key is placed
  // just inside the bottom of the visible band.
  const hidden = (height - visibleHeight) / 2;
  // The globe in the normal (not fullscreen) view has spare width beside it,
  // so its key stands upright just to the right of the globe instead.
  const keyRight = globe && !isFull;
  const globeDiameter = visibleHeight - (keyRight ? 28 : 74);
  const colorbar = keyRight ? {
    orientation: 'v', xanchor: 'left', yanchor: 'middle', y: 0.5,
    x: Math.min(0.9, 0.5 + (globeDiameter / 2 + 28) / Math.max(width, 1)),
    len: (visibleHeight * 0.55) / height, thickness: 9,
    title: { text: metricLabel, font: { color: MUTED, size: 11, family: FONT }, side: 'right' },
  } : {
    orientation: 'h', x: 0.5, xanchor: 'center',
    y: globe ? 1 - (height - hidden - 56) / height : -0.01, yanchor: 'top',
    len: Math.min(0.45, 420 / Math.max(width, 1)), thickness: 9,
    title: { text: metricLabel, font: { color: MUTED, size: 11, family: FONT }, side: 'top' },
  };
  Object.assign(colorbar, {
    outlinewidth: 0, bgcolor: 'rgba(0,0,0,0)',
    tickfont: { color: MUTED, size: 10, family: FONT }, exponentformat: 'B',
  });
  const hover = `<b>%{customdata[0]}</b><br>${metricLabel}: %{customdata[1]}<extra></extra>`;
  const customdata = places.map(p => [p.label, full(p.value)]);

  let trace;
  if (mode === 'countries' || mode === 'states') {
    const iso3 = mode === 'countries' && places.every(p => /^[A-Z]{3}$/.test(p.loc));
    trace = {
      type: 'choropleth',
      locationmode: mode === 'states' ? 'USA-states' : iso3 ? 'ISO-3' : 'country names',
      locations: places.map(p => p.loc), z: values, customdata, hovertemplate: hover,
      colorscale: rampFor(color), colorbar,
      marker: { line: { color: SURFACE, width: 0.6 } },
    };
  } else {
    // Bubbles: area (not diameter) follows the value, so big values aren't exaggerated.
    trace = {
      type: 'scattergeo', lat: places.map(p => p.lat), lon: places.map(p => p.lon),
      customdata, hovertemplate: hover,
      mode: mode === 'regions' ? 'markers+text' : 'markers',
      text: mode === 'regions' ? places.map(p => p.label) : undefined,
      textposition: 'bottom center', textfont: { color: TEXT, size: 11, family: FONT },
      marker: {
        size: values.map(v => 7 + 33 * Math.sqrt(Math.abs(v) / maxAbs)),
        color: values, colorscale: rampFor(color), colorbar, showscale: true,
        opacity: 0.9, line: { color: SURFACE, width: 1.2 },
      },
    };
  }

  const geo = {
    projection: {
      type: projection,
      ...(globe ? {
        rotation: { lon: rotation.lon, lat: rotation.lat },
        // Fill the visible height (less room for the key), times the user's zoom.
        scale: Math.max(0.05, globeDiameter / Math.min(width, height)) * (rotation.zoom || 1),
      } : {}),
    },
    scope: mode === 'states' ? 'usa' : 'world',
    bgcolor: SURFACE, showframe: false,
    showland: true, landcolor: '#1b1f2c',
    showocean: true, oceancolor: globe ? '#0f1726' : '#10131b',
    showlakes: true, lakecolor: globe ? '#0f1726' : '#10131b',
    showcountries: true, countrycolor: '#2c3245', countrywidth: 0.5,
    showcoastlines: true, coastlinecolor: '#2c3245', coastlinewidth: 0.5,
    showsubunits: mode === 'states', subunitcolor: '#2c3245',
    // Flat maps skip the empty Antarctic strip so the land fills the frame.
    lataxis: { showgrid: globe, gridcolor: 'rgba(148,163,184,0.08)', ...(globe || mode === 'states' ? {} : { range: [-58, 85] }) },
    lonaxis: { showgrid: globe, gridcolor: 'rgba(148,163,184,0.08)' },
  };
  if (!globe && mode !== 'states' && mode !== 'countries' && places.length > 1) geo.fitbounds = 'locations';

  return {
    data: [trace],
    layout: {
      // Width comes from the box, so going fullscreen really widens the map.
      paper_bgcolor: SURFACE, height, width, margin: globe ? { t: 0, r: 0, b: 0, l: 0 } : { t: 8, r: 8, b: 58, l: 8 },
      font: { color: TEXT, family: FONT, size: 12 }, dragmode: 'pan',
      hoverlabel: { bgcolor: '#1c2030', bordercolor: '#363b52', font: { family: FONT, color: TEXT, size: 12 } },
      geo,
    },
  };
}
