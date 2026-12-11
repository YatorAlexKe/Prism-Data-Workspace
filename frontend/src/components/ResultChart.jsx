import { useEffect, useMemo, useRef, useState } from 'react';
import { loadPlotly } from '../plotly.js';
import {
  CATEGORICAL, OTHER, MAX_CATEGORIES, SURFACE, SWATCHES,
  loadPrefs, savePrefs, gradientColor, withAlpha,
} from '../chartColors.js';
import { humanize } from './ResultTable.jsx';

const TYPES = [
  { id: 'bar', label: 'Bars' },
  { id: 'hbar', label: 'Horizontal' },
  { id: 'line', label: 'Line' },
  { id: 'area', label: 'Area' },
  { id: 'donut', label: 'Donut' },
  { id: 'scatter', label: 'Scatter' },
  { id: 'histogram', label: 'Histogram' },
];
// Charts that draw one mark per category, so repeated x values must be combined.
const CATEGORY_TYPES = new Set(['bar', 'hbar', 'line', 'area', 'donut']);
const TEXT = '#e2e8f0', MUTED = '#8b93a7', GRID = 'rgba(148, 163, 184, 0.10)';
const FONT = "'DM Sans', system-ui, sans-serif";

const num = v => {
  if (typeof v === 'number') return v;
  const n = Number(String(v ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : NaN;
};
const isNumericCol = (rows, c) => rows.length > 0 && rows.every(r => r[c] === '' || r[c] == null || !Number.isNaN(num(r[c])));
const looksOrdered = (rows, c) => isNumericCol(rows, c) || rows.every(r => /^\d{4}(-\d{2})?(-\d{2})?/.test(String(r[c] ?? '')));

// Old suggestions use Plotly names; map them onto this chart's types.
function normaliseType(t) {
  if (t === 'pie') return 'donut';
  return TYPES.some(x => x.id === t) ? t : 'bar';
}

export default function ResultChart({ result, suggestion, title }) {
  const cols = useMemo(() => result.columns.map(c => c.name || c), [result]);
  const rows = result.rows;
  const numericCols = useMemo(() => cols.filter(c => isNumericCol(rows, c)), [cols, rows]);

  const sug = suggestion || {};
  const [type, setType] = useState(normaliseType(sug.chart_type));
  const [xCol, setXCol] = useState(cols.includes(sug.x_column) ? sug.x_column : cols[0]);
  const [yCol, setYCol] = useState(
    cols.includes(sug.y_column) ? sug.y_column : (numericCols.find(c => c !== cols[0]) || cols[cols.length - 1]));
  const [agg, setAgg] = useState('sum');
  const [sort, setSort] = useState(null);   // null = pick a sensible default per type
  const [prefs, setPrefsState] = useState(loadPrefs);
  const [full, setFull] = useState(false);
  const plotRef = useRef(null);
  const pickerRef = useRef(null);
  const [picking, setPicking] = useState(null);   // category whose colour is being changed

  const setPrefs = patch => setPrefsState(p => { const next = { ...p, ...patch }; savePrefs(next); return next; });

  const hasRepeats = useMemo(() => {
    const seen = new Set();
    for (const r of rows) { const k = String(r[xCol]); if (seen.has(k)) return true; seen.add(k); }
    return false;
  }, [rows, xCol]);

  const effectiveSort = sort ?? ((type === 'line' || type === 'area') && looksOrdered(rows, xCol) ? 'x' : 'desc');

  // Points to draw: [{label, value}] for category charts.
  const points = useMemo(() => {
    if (!CATEGORY_TYPES.has(type)) return null;
    let pts;
    if (hasRepeats) {
      const groups = new Map();
      rows.forEach(r => {
        const k = String(r[xCol] ?? '');
        const g = groups.get(k) || { sum: 0, n: 0, rows: 0 };
        const v = num(r[yCol]);
        if (!Number.isNaN(v)) { g.sum += v; g.n += 1; }
        g.rows += 1;
        groups.set(k, g);
      });
      pts = [...groups.entries()].map(([label, g]) => ({
        label,
        value: agg === 'avg' ? (g.n ? g.sum / g.n : 0) : agg === 'count' ? g.rows : g.sum,
      }));
    } else {
      pts = rows.map(r => ({ label: String(r[xCol] ?? ''), value: num(r[yCol]) || 0 }));
    }
    if (effectiveSort === 'desc') pts.sort((a, b) => b.value - a.value);
    else if (effectiveSort === 'asc') pts.sort((a, b) => a.value - b.value);
    else if (effectiveSort === 'x') pts.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
    // A donut past the palette folds the smallest slices into "Other" (never a cycled colour).
    if (type === 'donut' && pts.length > MAX_CATEGORIES) {
      const sorted = [...pts].sort((a, b) => b.value - a.value);
      const keep = sorted.slice(0, MAX_CATEGORIES - 1);
      const rest = sorted.slice(MAX_CATEGORIES - 1).reduce((s, p) => s + p.value, 0);
      pts = [...keep, { label: 'Other', value: rest, other: true }];
    }
    return pts;
  }, [type, rows, xCol, yCol, agg, hasRepeats, effectiveSort]);

  // Colour per point, following the entity (the label), never its rank.
  const barLike = type === 'bar' || type === 'hbar';
  const categoryMode = type === 'donut' || (barLike && prefs.colorMode === 'category');
  const tooManyForCategory = categoryMode && type !== 'donut' && points && points.length > MAX_CATEGORIES;
  const colorFor = useMemo(() => {
    const slots = new Map();
    (points || []).forEach(p => {
      if (p.other) return;
      if (!slots.has(p.label)) slots.set(p.label, CATEGORICAL[slots.size % MAX_CATEGORIES]);
    });
    return p => p.other ? OTHER : (prefs.overrides[p.label] || slots.get(p.label) || CATEGORICAL[0]);
  }, [points, prefs.overrides]);

  const legendItems = categoryMode && points && !tooManyForCategory ? points : null;
  // The plot's height is set on its box too, so the frame never depends on
  // when Plotly finishes laying out.
  const plotHeight = full ? Math.max(420, window.innerHeight - 260)
    : type === 'hbar' && points ? Math.max(320, Math.min(900, 60 + points.length * 34))
      : 420;
  const yLabel = CATEGORY_TYPES.has(type) && hasRepeats
    ? `${agg === 'avg' ? 'Average' : agg === 'count' ? 'Count of' : 'Total'} ${humanize(yCol).toLowerCase()}`
    : humanize(yCol);

  useEffect(() => {
    let stale = false;
    loadPlotly().then(Plotly => {
      if (stale || !plotRef.current || !rows.length) return;
      const { data, layout } = buildFigure({
        type, points, rows, xCol, yCol, yLabel, prefs, colorFor, categoryMode: categoryMode && !tooManyForCategory, height: plotHeight,
      });
      Plotly.react(plotRef.current, data, layout, { responsive: true, displayModeBar: false });
    });
    return () => { stale = true; };
  }, [type, points, rows, xCol, yCol, yLabel, prefs, colorFor, categoryMode, tooManyForCategory, plotHeight]);

  // Fullscreen: Esc closes; the plot re-fits the new size.
  useEffect(() => {
    if (!full) return;
    const onKey = e => { if (e.key === 'Escape') setFull(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [full]);
  useEffect(() => {
    loadPlotly().then(P => { if (plotRef.current) P.Plots.resize(plotRef.current); });
  }, [full]);

  const downloadPng = () => loadPlotly().then(P => P.downloadImage(plotRef.current, {
    format: 'png', width: 1600, height: 900, scale: 1,
    filename: `prism_${(title || 'chart').replace(/[^\w-]+/g, '_')}_${new Date().toISOString().slice(0, 10)}`,
  }));

  const pickColor = label => {
    setPicking(label);
    requestAnimationFrame(() => pickerRef.current?.click());
  };

  if (!rows.length) {
    return <div className="empty-state"><div className="empty-icon">📊</div><div className="empty-text">No data to chart</div></div>;
  }

  return (
    <div className={`chart-shell${full ? ' chart-full' : ''}`}>
      <div className="chart-toolbar">
        <div className="seg" role="group" aria-label="Chart type">
          {TYPES.map(t => (
            <button key={t.id} className={type === t.id ? 'on' : ''} aria-pressed={type === t.id}
              onClick={() => { setType(t.id); setSort(null); }}>{t.label}</button>
          ))}
        </div>
        <div className="chart-actions">
          <button className="chart-icon-btn" onClick={downloadPng} title="Download as PNG">↓ PNG</button>
          <button className="chart-icon-btn" onClick={() => setFull(f => !f)} title={full ? 'Exit fullscreen (Esc)' : 'Fullscreen'}>
            {full ? '✕ Close' : '⛶ Fullscreen'}
          </button>
        </div>
      </div>

      <div className="chart-controls2">
        <label className="cc">
          <span>{type === 'histogram' ? 'Values' : type === 'hbar' ? 'Categories' : 'X axis'}</span>
          <select value={xCol} onChange={e => setXCol(e.target.value)}>
            {cols.map(c => <option key={c} value={c}>{humanize(c)}</option>)}
          </select>
        </label>
        {type !== 'histogram' && (
          <label className="cc">
            <span>{type === 'hbar' ? 'Length' : 'Y axis'}</span>
            <select value={yCol} onChange={e => setYCol(e.target.value)}>
              {(numericCols.length ? numericCols : cols).map(c => <option key={c} value={c}>{humanize(c)}</option>)}
            </select>
          </label>
        )}
        {CATEGORY_TYPES.has(type) && hasRepeats && (
          <label className="cc" title={`${humanize(xCol)} repeats across rows, so the rows are combined`}>
            <span>Combine</span>
            <select value={agg} onChange={e => setAgg(e.target.value)}>
              <option value="sum">Sum</option>
              <option value="avg">Average</option>
              <option value="count">Count</option>
            </select>
          </label>
        )}
        {CATEGORY_TYPES.has(type) && (
          <label className="cc">
            <span>Order</span>
            <select value={effectiveSort} onChange={e => setSort(e.target.value)}>
              <option value="desc">Largest first</option>
              <option value="asc">Smallest first</option>
              <option value="x">By {humanize(xCol).toLowerCase()}</option>
              <option value="none">As returned</option>
            </select>
          </label>
        )}
        {(type === 'bar' || type === 'hbar') && (
          <label className="cc cc-check">
            <input type="checkbox" checked={prefs.showValues} onChange={e => setPrefs({ showValues: e.target.checked })} />
            <span>Show values</span>
          </label>
        )}
      </div>

      {type !== 'donut' && (
        <div className="chart-colors">
          <span className="cc-label">Colour</span>
          {(type === 'bar' || type === 'hbar') && (
            <div className="seg seg-sm" role="group" aria-label="Colour mode">
              <button className={prefs.colorMode === 'single' ? 'on' : ''} onClick={() => setPrefs({ colorMode: 'single' })}>Single</button>
              <button className={prefs.colorMode === 'category' ? 'on' : ''} onClick={() => setPrefs({ colorMode: 'category' })}>By category</button>
              <button className={prefs.colorMode === 'gradient' ? 'on' : ''} onClick={() => setPrefs({ colorMode: 'gradient' })}>Gradient</button>
            </div>
          )}
          {(prefs.colorMode !== 'category' || !barLike) && (
            <div className="swatches" role="group" aria-label="Pick a colour">
              {SWATCHES.map(c => (
                <button key={c} className={`swatch${prefs.singleColor === c ? ' on' : ''}`} style={{ background: c }}
                  onClick={() => setPrefs({ singleColor: c })} aria-label={`Colour ${c}`} title={c} />
              ))}
              <label className="swatch swatch-custom" title="Any colour">
                <input type="color" value={prefs.singleColor} onChange={e => setPrefs({ singleColor: e.target.value })} />
                <span>+</span>
              </label>
            </div>
          )}
          {tooManyForCategory && (
            <span className="cc-note">By category works with up to {MAX_CATEGORIES} bars; showing one colour.</span>
          )}
        </div>
      )}

      <div className="chart-plot" style={{ height: plotHeight + 14 }}>
        <div ref={plotRef} style={{ height: plotHeight }} />
      </div>

      {legendItems && (
        <div className="chart-legend">
          {legendItems.map(p => (
            <button key={p.label} className="legend-item" onClick={() => !p.other && pickColor(p.label)}
              title={p.other ? 'Smaller slices combined' : 'Click to change this colour'}>
              <i style={{ background: colorFor(p) }} />{p.label || '(blank)'}
            </button>
          ))}
          {Object.keys(prefs.overrides).length > 0 && (
            <button className="legend-reset" onClick={() => setPrefs({ overrides: {} })}>Reset colours</button>
          )}
          <input
            ref={pickerRef}
            type="color"
            className="visually-hidden"
            value={picking ? colorFor({ label: picking }) : '#000000'}
            onChange={e => picking && setPrefs({ overrides: { ...prefs.overrides, [picking]: e.target.value } })}
            aria-label="Category colour"
          />
        </div>
      )}
      {sug.reason && sug.reason !== 'Default chart' && !full && <div className="chart-reason">💡 {sug.reason}</div>}
    </div>
  );
}

function buildFigure({ type, points, rows, xCol, yCol, yLabel, prefs, colorFor, categoryMode, height }) {
  const base = prefs.singleColor;
  const hover = {
    bgcolor: '#1c2030', bordercolor: '#363b52',
    font: { family: FONT, color: TEXT, size: 12 },
  };
  const axis = {
    gridcolor: GRID, zeroline: false, linecolor: 'rgba(148,163,184,0.25)',
    tickfont: { color: MUTED, size: 11, family: FONT }, automargin: true,
    title: { font: { color: MUTED, size: 12, family: FONT }, standoff: 12 },
    separatethousands: true,
  };
  const layout = {
    paper_bgcolor: SURFACE, plot_bgcolor: SURFACE,
    font: { color: TEXT, family: FONT, size: 12 },
    margin: { t: 16, r: 24, b: 16, l: 16 },
    height, showlegend: false, hoverlabel: hover, bargap: 0.28, barcornerradius: 6,
    xaxis: { ...axis }, yaxis: { ...axis },
  };
  const fmtY = '%{y:,.4~f}', fmtX = '%{x:,.4~f}';

  // Per-point colours for category charts.
  let markerColors = base;
  if (points) {
    if (categoryMode) markerColors = points.map(colorFor);
    else if (prefs.colorMode === 'gradient' && (type === 'bar' || type === 'hbar')) {
      const vals = points.map(p => p.value), lo = Math.min(...vals), hi = Math.max(...vals);
      markerColors = points.map(p => gradientColor(base, hi === lo ? 1 : (p.value - lo) / (hi - lo)));
    }
  }

  if (type === 'donut') {
    const total = points.reduce((s, p) => s + p.value, 0);
    return {
      data: [{
        type: 'pie', hole: 0.58, sort: false, direction: 'clockwise',
        labels: points.map(p => p.label), values: points.map(p => p.value),
        marker: { colors: points.map(colorFor), line: { color: SURFACE, width: 2 } },
        textinfo: 'percent', textposition: 'inside', insidetextorientation: 'horizontal',
        textfont: { family: FONT, color: '#ffffff', size: 12 },
        hovertemplate: `<b>%{label}</b><br>${yLabel}: %{value:,.4~f}<br>%{percent}<extra></extra>`,
      }],
      layout: {
        ...layout, margin: { t: 16, r: 16, b: 16, l: 16 },
        annotations: [{
          text: `<span style="font-size:22px;color:${TEXT}"><b>${compact(total)}</b></span><br><span style="font-size:11px;color:${MUTED}">${yLabel}</span>`,
          showarrow: false, font: { family: FONT },
        }],
      },
    };
  }

  if (type === 'histogram') {
    return {
      data: [{
        type: 'histogram', x: rows.map(r => num(r[xCol])).filter(v => !Number.isNaN(v)),
        marker: { color: base, line: { color: SURFACE, width: 1.5 } },
        hovertemplate: `${humanize(xCol)}: %{x}<br>Rows: %{y:,}<extra></extra>`,
      }],
      layout: { ...layout, bargap: 0.04, xaxis: { ...axis, title: { ...axis.title, text: humanize(xCol) } },
        yaxis: { ...axis, title: { ...axis.title, text: 'Rows' } } },
    };
  }

  if (type === 'scatter') {
    return {
      data: [{
        type: 'scatter', mode: 'markers',
        x: rows.map(r => r[xCol]), y: rows.map(r => num(r[yCol])),
        marker: { color: withAlpha(base, 0.85), size: 9, line: { color: SURFACE, width: 1.5 } },
        hovertemplate: `${humanize(xCol)}: %{x}<br>${humanize(yCol)}: ${fmtY}<extra></extra>`,
      }],
      layout: { ...layout, xaxis: { ...axis, title: { ...axis.title, text: humanize(xCol) } },
        yaxis: { ...axis, title: { ...axis.title, text: humanize(yCol) } } },
    };
  }

  const labels = points.map(p => p.label);
  const values = points.map(p => p.value);

  if (type === 'line' || type === 'area') {
    return {
      data: [{
        type: 'scatter', mode: points.length > 40 ? 'lines' : 'lines+markers',
        x: labels, y: values, line: { color: base, width: 2.5, shape: 'spline', smoothing: 0.4 },
        marker: { color: base, size: 8, line: { color: SURFACE, width: 2 } },
        fill: type === 'area' ? 'tozeroy' : 'none', fillcolor: withAlpha(base, 0.16),
        hovertemplate: `<b>%{x}</b><br>${yLabel}: ${fmtY}<extra></extra>`,
      }],
      layout: { ...layout, hovermode: 'x unified',
        xaxis: { ...axis, title: { ...axis.title, text: humanize(xCol) }, type: 'category', showspikes: true,
          spikecolor: 'rgba(148,163,184,0.4)', spikethickness: 1, spikedash: 'dot', spikemode: 'across' },
        yaxis: { ...axis, title: { ...axis.title, text: yLabel }, rangemode: 'tozero' } },
    };
  }

  // Bars (vertical or horizontal): rounded ends, a gap between bars.
  const horizontal = type === 'hbar';
  const showValues = prefs.showValues && points.length <= 20;
  const bar = {
    type: 'bar', orientation: horizontal ? 'h' : 'v',
    x: horizontal ? values : labels, y: horizontal ? labels : values,
    marker: { color: markerColors, cornerradius: 6 },
    hovertemplate: horizontal
      ? `<b>%{y}</b><br>${yLabel}: ${fmtX}<extra></extra>`
      : `<b>%{x}</b><br>${yLabel}: ${fmtY}<extra></extra>`,
  };
  if (showValues) {
    bar.text = values.map(compact);
    bar.textposition = 'outside';
    bar.textfont = { family: FONT, color: TEXT, size: 11 };
    bar.cliponaxis = false;
  }
  const catAxis = { ...axis, title: { ...axis.title, text: humanize(xCol) }, type: 'category', gridcolor: 'rgba(0,0,0,0)' };
  const valAxis = { ...axis, title: { ...axis.title, text: yLabel }, rangemode: 'tozero' };
  return {
    data: [bar],
    layout: horizontal
      ? { ...layout, xaxis: valAxis, yaxis: { ...catAxis, autorange: 'reversed' } }
      : { ...layout, xaxis: catAxis, yaxis: valAxis },
  };
}

function compact(n) {
  if (!Number.isFinite(n)) return '';
  return Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}
