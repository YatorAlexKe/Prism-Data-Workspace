import { useMemo, useState } from 'react';

// Result grid: numbers right-aligned with thousands separators, readable
// headers (the raw column name stays in the tooltip), click a header to sort.

// Columns whose numbers are labels, not quantities: no separators (2,024 or
// an id of 10,045 would read wrong) and no thousands grouping in sorting text.
const LABEL_NUMBER = /(^|_)(id|ids|year|yr|zip|postal|postcode|code|phone|lat|latitude|lon|lng|long|longitude)($|_)/i;

const toNumber = v => {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string') return NaN;
  const s = v.trim();
  return s === '' ? NaN : Number(s);
};

export function humanize(name) {
  const s = String(name).replace(/_+/g, ' ').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

export default function ResultTable({ result }) {
  const [sort, setSort] = useState({ col: null, dir: 'asc' });
  const cols = useMemo(() => (result?.columns || []).map(c => c.name || c), [result]);

  // A column is numeric when every non-empty value parses as a number.
  const numeric = useMemo(() => {
    const out = {};
    cols.forEach(c => {
      let seen = 0, ok = true;
      for (const r of result?.rows || []) {
        const v = r[c];
        if (v === '' || v === null || v === undefined) continue;
        seen++;
        if (Number.isNaN(toNumber(v))) { ok = false; break; }
      }
      out[c] = ok && seen > 0;
    });
    return out;
  }, [cols, result]);

  const rows = useMemo(() => {
    const list = result?.rows || [];
    if (!sort.col) return list;
    const c = sort.col, dir = sort.dir === 'asc' ? 1 : -1;
    const empty = v => v === '' || v === null || v === undefined;
    return [...list].sort((a, b) => {
      const x = a[c], y = b[c];
      if (empty(x) !== empty(y)) return empty(x) ? 1 : -1;   // blanks always last
      if (numeric[c]) return (toNumber(x) - toNumber(y)) * dir;
      return String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' }) * dir;
    });
  }, [result, sort, numeric]);

  if (!result) return null;

  const fmt = (c, v) => {
    if (v === '' || v === null || v === undefined) return <span className="rt-empty">—</span>;
    if (!numeric[c] || LABEL_NUMBER.test(c)) return String(v);
    const n = toNumber(v);
    return n.toLocaleString(undefined, { maximumFractionDigits: Math.abs(n) < 1 ? 4 : 2 });
  };

  const clickHeader = c => setSort(s =>
    s.col !== c ? { col: c, dir: numeric[c] ? 'desc' : 'asc' }      // numbers: biggest first
      : s.dir === (numeric[c] ? 'desc' : 'asc') ? { col: c, dir: numeric[c] ? 'asc' : 'desc' }
        : { col: null, dir: 'asc' });                                  // third click: original order

  const meta = (
    <div className="result-meta">
      {result.truncated ? (
        <span>
          Showing first <span className="count">{result.row_count.toLocaleString()}</span>
          {result.total_count != null && <> of <span className="count">{result.total_count.toLocaleString()}</span></>} rows
          {' '}— use ↓ CSV or ↓ Excel to download them all
        </span>
      ) : (
        <span><span className="count">{result.row_count.toLocaleString()}</span> {result.row_count === 1 ? 'row' : 'rows'}</span>
      )}
      <span>{cols.length} columns</span>
      {sort.col && (
        <button className="rt-clear-sort" onClick={() => setSort({ col: null, dir: 'asc' })}>
          Sorted by {humanize(sort.col)} {sort.dir === 'asc' ? '↑' : '↓'} · clear
        </button>
      )}
    </div>
  );

  if (!result.rows.length) {
    return (
      <>
        {meta}
        <div className="empty-state"><div className="empty-icon">∅</div><div className="empty-text">No rows returned</div></div>
      </>
    );
  }

  return (
    <>
      {meta}
      <div className="table-container">
        <table className="rt">
          <thead>
            <tr>
              {cols.map(c => {
                const active = sort.col === c;
                return (
                  <th
                    key={c}
                    className={`${numeric[c] ? 'rt-num' : ''}${active ? ' rt-sorted' : ''}`}
                    aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  >
                    <button className="rt-th" onClick={() => clickHeader(c)} title={`${c} · click to sort`}>
                      <span>{humanize(c)}</span>
                      <span className="rt-arrow" aria-hidden="true">{active ? (sort.dir === 'asc' ? '↑' : '↓') : '↕'}</span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, ri) => (
              <tr key={ri}>
                {cols.map(c => (
                  <td key={c} className={numeric[c] ? 'rt-num' : ''} title={String(row[c] ?? '')}>{fmt(c, row[c])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
