// Plotly and the world map outlines ship with the app so charts and maps work
// with no internet connection. Plotly is large, so it loads on first use.
let plotly;
let plotlyWithMaps;

export function loadPlotly() {
  plotly ??= import('plotly.js-dist-min').then(m => m.default ?? m);
  return plotly;
}

// Plotly would otherwise download the outlines from its CDN when drawing a map.
export function loadPlotlyWithMaps() {
  plotlyWithMaps ??= import('sane-topojson/dist/world_110m.json').then(m => {
    window.PlotlyGeoAssets = { topojson: { world_110m: m.default ?? m } };
    return loadPlotly();
  });
  return plotlyWithMaps;
}
