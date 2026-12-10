import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { API } from '../api.js';
import { useApp } from '../AppContext.jsx';
import { useEditDataset } from '../components/EditDatasetContext.jsx';
import { useDeleteDataset } from '../components/DeleteDatasetContext.jsx';

// How many dataset cards show before "Show all". Searching or filtering
// always shows every match.
const PREVIEW_COUNT = 8;

const FORMATS = {
  csv: { label: 'CSV', short: 'CSV' },
  excel: { label: 'Excel', short: 'XLS' },
  json: { label: 'JSON', short: 'JSON' },
  image: { label: 'Image', short: 'IMG' },
  url: { label: 'Link', short: 'URL' },
  google_sheets: { label: 'Google Sheets', short: 'GS' },
};
const fmtInfo = f => FORMATS[f] || { label: f.toUpperCase(), short: f.slice(0, 4).toUpperCase() };

// A readable name for a dataset. URL imports are stored under the full URL,
// which can be very long and can carry access tokens in the query string, so
// show the file name and host instead and drop the query string.
function displayName(d) {
  const raw = d.name || d.table_name;
  if (/^https?:\/\//i.test(raw)) {
    try {
      const u = new URL(raw);
      const host = u.hostname.replace(/^www\./, '');
      if (host === 'docs.google.com') return { title: 'Google Sheets link', hint: host };
      const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
      return { title: last || host, hint: host };
    } catch { /* fall through */ }
  }
  return { title: raw, hint: null };
}

// SQLite stores "YYYY-MM-DD HH:MM:SS" in UTC.
function parseDate(s) {
  if (!s) return null;
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
  return isNaN(d) ? null : d;
}
function shortDate(s) {
  const d = parseDate(s);
  if (!d) return '';
  const opts = { month: 'short', day: 'numeric' };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString(undefined, opts);
}
const num = n => (n ?? 0).toLocaleString();

// Dashboard: stat cards, a searchable dataset grid and recent queries.
export default function Dashboard() {
  const navigate = useNavigate();
  const { openEditDataset } = useEditDataset();
  const { openDeleteDataset } = useDeleteDataset();
  const { allDatasets, setAllDatasets, setSelectedTables, setCurrentTable, setHistoryCount } = useApp();

  const [history, setHistory] = useState([]);
  const [stats, setStats] = useState({ queries: 0, saved: 0, projects: 0 });
  const [search, setSearch] = useState('');
  const [format, setFormat] = useState('all');
  const [sort, setSort] = useState('newest');
  const [showAll, setShowAll] = useState(false);
  const [menuFor, setMenuFor] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const [dsRes, hRes, pRes, qRes] = await Promise.all([
          fetch(`${API}/datasets`),
          fetch(`${API}/query/history`),
          fetch(`${API}/projects`),
          fetch(`${API}/queries/saved`),
        ]);
        const ds = (await dsRes.json()).datasets || [];
        const hist = (await hRes.json()).history || [];
        const proj = (await pRes.json()).projects || [];
        const saved = (await qRes.json()).queries || [];
        setHistory(hist);
        setStats({ queries: hist.length, saved: saved.length, projects: proj.length });
        // Push datasets into AppContext so the sidebar updates too — and so the
        // cards below stay reactive when refreshDatasets() is called after
        // create/edit/delete elsewhere in the app.
        setAllDatasets(ds);
        setHistoryCount(hist.length);
      } catch (e) { }
    })();
  }, [setAllDatasets, setHistoryCount]);

  // Close the "more" menu on any outside click or Escape.
  useEffect(() => {
    if (!menuFor) return;
    const close = () => setMenuFor(null);
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuFor]);

  const formatCounts = useMemo(() => {
    const counts = {};
    allDatasets.forEach(d => { const f = d.file_format || 'csv'; counts[f] = (counts[f] || 0) + 1; });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [allDatasets]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = allDatasets.filter(d => {
      if (format !== 'all' && (d.file_format || 'csv') !== format) return false;
      if (!q) return true;
      return [displayName(d).title, d.table_name, d.name].some(s => (s || '').toLowerCase().includes(q));
    });
    if (sort === 'name') list = [...list].sort((a, b) => displayName(a).title.localeCompare(displayName(b).title));
    else if (sort === 'rows') list = [...list].sort((a, b) => (b.row_count || 0) - (a.row_count || 0));
    else list = [...list].sort((a, b) => (parseDate(b.created_at) || 0) - (parseDate(a.created_at) || 0));
    return list;
  }, [allDatasets, search, format, sort]);

  const filtering = search.trim() !== '' || format !== 'all';
  const visible = filtering || showAll ? filtered : filtered.slice(0, PREVIEW_COUNT);
  const hidden = filtered.length - visible.length;

  // Equivalent of the old goQueryWith()/goProfileWith()/replayQuery() helpers.
  const goQueryWith = (tableName) => {
    setSelectedTables([tableName]);
    setCurrentTable(tableName);
    navigate('/query');
  };
  const goProfileWith = (tableName) => {
    navigate(`/profile/${encodeURIComponent(tableName)}`);
  };
  const replayQuery = (question, tableName) => {
    if (tableName) {
      setSelectedTables([tableName]);
      setCurrentTable(tableName);
    }
    // Preserve the question so the query page can pre-fill its input.
    sessionStorage.setItem('prism:replay-question', question || '');
    navigate('/query');
  };

  return (
    <div className="page active">
      <div className="dashboard">
        <div className="stat-grid">
          <StatCard label="Datasets" value={allDatasets.length} sub="imported" accent="var(--green)" />
          <StatCard label="Queries Run" value={stats.queries} sub="recent history" accent="var(--blue)" />
          <StatCard label="Saved Queries" value={stats.saved} sub="across projects" accent="var(--purple)" />
          <StatCard label="Projects" value={stats.projects} sub="workspaces" accent="var(--orange)" />
        </div>

        <div className="dash-section-head">
          <div className="section-title" style={{ marginBottom: 0 }}>
            Datasets <span className="dash-count">{allDatasets.length}</span>
          </div>
          {allDatasets.length > 0 && (
            <div className="dash-tools">
              <input
                className="dash-search"
                type="search"
                placeholder="Search datasets…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                aria-label="Search datasets"
              />
              <select className="dash-sort" value={sort} onChange={e => setSort(e.target.value)} aria-label="Sort datasets">
                <option value="newest">Newest first</option>
                <option value="name">Name A–Z</option>
                <option value="rows">Most rows</option>
              </select>
              <button className="btn btn-primary btn-sm" onClick={() => navigate('/ingest')}>+ Import</button>
            </div>
          )}
        </div>

        {formatCounts.length > 1 && (
          <div className="dash-chips" role="group" aria-label="Filter by format">
            <Chip active={format === 'all'} onClick={() => setFormat('all')}>All <span>{allDatasets.length}</span></Chip>
            {formatCounts.map(([f, n]) => (
              <Chip key={f} active={format === f} onClick={() => setFormat(format === f ? 'all' : f)}>
                <i className={`dot fmt-dot-${f}`} />{fmtInfo(f).label} <span>{n}</span>
              </Chip>
            ))}
          </div>
        )}

        {allDatasets.length === 0 ? (
          <div className="dash-empty">
            <div className="dash-empty-title">No datasets yet</div>
            <div>Import a CSV, Excel, JSON or image file, or connect a database, to start asking questions.</div>
            <button className="btn btn-primary" onClick={() => navigate('/ingest')}>Import data</button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="dash-empty">
            <div>No datasets match your search.</div>
            <button className="btn btn-ghost btn-sm" onClick={() => { setSearch(''); setFormat('all'); }}>Clear filters</button>
          </div>
        ) : (
          <div className="dataset-grid">
            {visible.map(d => (
              <DatasetCard
                key={d.table_name}
                d={d}
                menuOpen={menuFor === d.table_name}
                onToggleMenu={() => setMenuFor(menuFor === d.table_name ? null : d.table_name)}
                onQuery={() => goQueryWith(d.table_name)}
                onProfile={() => goProfileWith(d.table_name)}
                onEdit={() => { setMenuFor(null); openEditDataset(d.table_name); }}
                onDelete={() => { setMenuFor(null); openDeleteDataset(d.table_name); }}
              />
            ))}
          </div>
        )}

        {!filtering && filtered.length > PREVIEW_COUNT && (
          <div className="dash-more">
            <button className="btn btn-ghost btn-sm" onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Show fewer' : `Show all ${filtered.length} datasets (${hidden} more)`}
            </button>
          </div>
        )}

        <div className="dash-section-head">
          <div className="section-title" style={{ marginBottom: 0 }}>Recent Queries</div>
          {history.length > 0 && (
            <button className="dash-link" onClick={() => navigate('/history')}>View all history →</button>
          )}
        </div>
        {history.length === 0 ? (
          <div className="dash-empty dash-empty-sm">No queries yet. Pick a dataset and ask a question.</div>
        ) : (
          <div className="recent-list">
            {history.slice(0, 5).map((h, i) => (
              <button key={i} className="recent-item" onClick={() => replayQuery(h.question, h.table_name)}>
                <div className="recent-main">
                  <div className="recent-q">{h.question || 'Direct SQL'}</div>
                  <div className="recent-sql">{h.sql_query}</div>
                </div>
                <div className="recent-meta">
                  {h.table_name && <span className="recent-table">{h.table_name}</span>}
                  <span>{num(h.row_count)} {h.row_count === 1 ? 'row' : 'rows'}</span>
                  {h.created_at && <span>{shortDate(h.created_at)}</span>}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function DatasetCard({ d, menuOpen, onToggleMenu, onQuery, onProfile, onEdit, onDelete }) {
  const fmt = d.file_format || 'csv';
  const info = fmtInfo(fmt);
  const { title, hint } = displayName(d);
  const q = d.data_quality_score;
  const scored = q !== null && q !== undefined;
  const qc = q > 80 ? 'var(--green)' : q > 60 ? 'var(--yellow)' : 'var(--red)';
  const added = shortDate(d.created_at);

  return (
    <div className="dataset-card" onClick={onQuery} title={`Query ${title}`}>
      <div className="dc-head">
        <div className={`dc-icon fmt-${fmt}`}>{info.short}</div>
        <div className="dc-titles">
          <div className="dc-name" title={d.name || d.table_name}>{title}</div>
          <div className="dc-sub">
            {info.label}{hint ? ` · ${hint}` : ''}{added ? ` · ${added}` : ''}
          </div>
        </div>
        <div className="dc-menu-wrap" onClick={e => e.stopPropagation()}>
          <button
            className="dc-menu-btn"
            aria-label={`More actions for ${title}`}
            aria-expanded={menuOpen}
            onClick={e => { e.stopPropagation(); onToggleMenu(); }}
          >⋯</button>
          {menuOpen && (
            <div className="dc-menu" role="menu">
              <button role="menuitem" onClick={onEdit}>✎ Edit</button>
              <button role="menuitem" className="danger" onClick={onDelete}>🗑 Delete</button>
            </div>
          )}
        </div>
      </div>

      <div className="dc-stats">
        <div><b>{num(d.row_count)}</b> rows</div>
        <div><b>{num(d.col_count)}</b> columns</div>
      </div>

      <div className="dc-quality">
        <span className="dc-quality-label">Quality</span>
        <div className="quality-bar">
          {scored && <div className="quality-fill" style={{ width: `${q}%`, background: qc }} />}
        </div>
        <span className="dc-quality-val" style={{ color: scored ? qc : 'var(--muted)' }}>
          {scored ? `${Math.round(q)}%` : '—'}
        </span>
      </div>

      <div className="dc-actions">
        <button className="btn btn-blue btn-sm" onClick={e => { e.stopPropagation(); onQuery(); }}>Ask a question</button>
        <button className="btn btn-ghost btn-sm" onClick={e => { e.stopPropagation(); onProfile(); }}>Profile</button>
      </div>
    </div>
  );
}

function Chip({ active, onClick, children }) {
  return (
    <button className={`dash-chip${active ? ' active' : ''}`} aria-pressed={active} onClick={onClick}>
      {children}
    </button>
  );
}

function StatCard({ label, value, sub, accent }) {
  return (
    <div className="stat-card" style={{ '--accent': accent }}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{num(value)}</div>
      <div className="stat-sub">{sub}</div>
    </div>
  );
}
