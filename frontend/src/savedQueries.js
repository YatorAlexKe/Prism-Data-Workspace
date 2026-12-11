// Opening a saved query: the Query page picks this up on arrival, re-runs the
// saved SQL and shows the fresh result (data may have changed since saving).
export const RUN_SAVED_KEY = 'prism:run-saved';
// A question typed on the Dashboard, asked as soon as the Query page opens.
export const ASK_NOW_KEY = 'prism:ask-now';

export function openSavedQuery(navigate, app, q) {
  sessionStorage.setItem(RUN_SAVED_KEY, JSON.stringify({
    id: q.id,
    name: q.name,
    question: q.question || '',
    sql: q.sql_query,
    table_name: q.table_name,
  }));
  if (q.table_name) {
    app.setSelectedTables([q.table_name]);
    app.setCurrentTable(q.table_name);
  }
  navigate('/query');
}

// SQLite stores "YYYY-MM-DD HH:MM:SS" in UTC.
export function shortDate(s) {
  if (!s) return '';
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
  if (isNaN(d)) return '';
  const opts = { month: 'short', day: 'numeric' };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString(undefined, opts);
}
