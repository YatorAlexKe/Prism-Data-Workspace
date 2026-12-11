import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { API } from '../api.js';
import { useApp } from '../AppContext.jsx';
import { useEditDataset } from '../components/EditDatasetContext.jsx';
import { useDeleteDataset } from '../components/DeleteDatasetContext.jsx';
import OrbitPrism from '../components/OrbitPrism.jsx';
import { ASK_NOW_KEY } from '../savedQueries.js';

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
  // A plain day ("2026-12-11", from the stats) is a local calendar day.
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(`${s}T00:00:00`);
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
function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Working late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

// Dashboard: stat cards, a searchable dataset grid and recent queries.
export default function Dashboard() {
  const navigate = useNavigate();
  const { openEditDataset } = useEditDataset();
  const { openDeleteDataset } = useDeleteDataset();
  const { allDatasets, setAllDatasets, setSelectedTables, setCurrentTable, setHistoryCount, llmProvider, llmModel } = useApp();

  const [history, setHistory] = useState([]);
  const [saved, setSaved] = useState([]);
  const [projects, setProjects] = useState([]);
  const [qstats, setQstats] = useState(null);      // {total, per_day, avg_answer_ms, answers_timed}
  const [ollama, setOllama] = useState(null);      // {available, default, models}
  const [ask, setAsk] = useState('');
  const [askTable, setAskTable] = useState('');
  const [askFocus, setAskFocus] = useState(false);
  const [askIdeas, setAskIdeas] = useState([]);
  const [search, setSearch] = useState('');
  const [format, setFormat] = useState('all');
  const [sort, setSort] = useState('newest');
  const [showAll, setShowAll] = useState(false);
  const [menuFor, setMenuFor] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const [dsRes, hRes, pRes, qRes, sRes] = await Promise.all([
          fetch(`${API}/datasets`),
          fetch(`${API}/query/history`),
          fetch(`${API}/projects`),
          fetch(`${API}/queries/saved`),
          fetch(`${API}/query/stats`),
        ]);
        const ds = (await dsRes.json()).datasets || [];
        const hist = (await hRes.json()).history || [];
        const proj = (await pRes.json()).projects || [];
        const sv = (await qRes.json()).queries || [];
        const st = await sRes.json();
        setHistory(hist);
        setSaved(sv);
        setProjects(proj);
        setQstats(st);
        // Push datasets into AppContext so the sidebar updates too — and so the
        // cards below stay reactive when refreshDatasets() is called after
        // create/edit/delete elsewhere in the app.
        setAllDatasets(ds);
        setHistoryCount(st.total ?? hist.length);
      } catch (e) { }
    })();
    fetch(`${API}/llm/models`).then(r => r.json()).then(setOllama).catch(() => setOllama({ available: false, models: [] }));
  }, [setAllDatasets, setHistoryCount]);

  // The Ask box defaults to the newest dataset; its ideas follow the choice.
  const newest = useMemo(() => [...allDatasets].sort((a, b) => (parseDate(b.created_at) || 0) - (parseDate(a.created_at) || 0)), [allDatasets]);
  useEffect(() => { if (!askTable && newest[0]) setAskTable(newest[0].table_name); }, [newest, askTable]);
  useEffect(() => {
    setAskIdeas([]);
    if (!askTable) return;
    let off = false;
    fetch(`${API}/query/suggestions/${encodeURIComponent(askTable)}`)
      .then(r => (r.ok ? r.json() : { suggestions: [] }))
      .then(d => { if (!off) setAskIdeas((d.suggestions || []).filter(x => !/^show (the )?(first|all)\b/i.test(x)).slice(0, 3)); })
      .catch(() => {});
    return () => { off = true; };
  }, [askTable]);

  const askNow = (text = ask) => {
    const q = text.trim();
    if (!q || !askTable) return;
    setSelectedTables([askTable]);
    setCurrentTable(askTable);
    sessionStorage.setItem(ASK_NOW_KEY, q);
    navigate('/query');
  };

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
        {/* Hero: greet, ask straight away, and a small prism living in the light. */}
        <section className={`dash-hero${askFocus ? ' focus' : ''}`}>
          <div className="dash-hero-main">
            <div className="dash-hero-kicker">{todayLabel()}</div>
            <h1 className="dash-hero-title">{greeting()}</h1>
            <p className="dash-hero-sub">Ask anything about your data. It stays on this machine.</p>
            {allDatasets.length > 0 ? (
              <>
                <form className="dash-ask" onSubmit={e => { e.preventDefault(); askNow(); }}>
                  <input
                    type="text"
                    value={ask}
                    onChange={e => setAsk(e.target.value)}
                    onFocus={() => setAskFocus(true)}
                    onBlur={() => setAskFocus(false)}
                    placeholder="Ask a question about this dataset…"
                    aria-label="Ask a question"
                  />
                  <select value={askTable} onChange={e => setAskTable(e.target.value)} aria-label="Dataset to ask about">
                    {newest.map(d => <option key={d.table_name} value={d.table_name}>{d.table_name}</option>)}
                  </select>
                  <button className="btn btn-primary" type="submit" disabled={!ask.trim()}>Ask →</button>
                </form>
                {askIdeas.length > 0 && (
                  <div className="dash-ideas">
                    <span>Try</span>
                    {askIdeas.map(q => <button key={q} type="button" onClick={() => askNow(q)}>{q}</button>)}
                  </div>
                )}
              </>
            ) : (
              <button className="btn btn-primary" onClick={() => navigate('/ingest')}>Import your first dataset →</button>
            )}
          </div>
          <div className="dash-hero-art"><OrbitPrism focus={askFocus || ask.trim() !== ''} /></div>
        </section>

        <div className="stat-grid">
          <StatCard label="Datasets" value={allDatasets.length} accent="#4ade80"
            spark={cumulative(allDatasets.map(d => d.created_at))}
            sub={deltaText(allDatasets.map(d => d.created_at), 'added')} />
          <StatCard label="Questions asked" value={qstats?.total ?? history.length} accent="#60a5fa"
            spark={(qstats?.per_day || []).slice(-14).map(d => d.count)} bars
            sub={qstats ? `${weekSum(qstats.per_day)} this week` : ''} />
          <StatCard label="Saved queries" value={saved.length} accent="#a78bfa"
            spark={cumulative(saved.map(q => q.created_at))}
            sub={deltaText(saved.map(q => q.created_at), 'saved')} />
          <StatCard label="Projects" value={projects.length} accent="#fb923c"
            spark={cumulative(projects.map(p => p.created_at))}
            sub={deltaText(projects.map(p => p.created_at), 'created')} />
        </div>

        <div className="dash-insights">
          <div className="dash-card dash-activity">
            <div className="dash-card-head">
              <div>
                <div className="dash-card-title">Activity</div>
                <div className="dash-card-sub">{activitySummary(qstats?.per_day)}</div>
              </div>
            </div>
            <ActivityChart days={qstats?.per_day || []} />
          </div>

          <div className="dash-card dash-model">
            <div className="dash-card-title">Model</div>
            <div className="dash-model-name">
              <span className={`llm-dot ${llmProvider !== 'ollama' ? 'ok' : ollama === null ? 'wait' : ollama.available ? 'ok' : 'bad'}`} />
              {llmProvider === 'ollama' ? (llmModel || ollama?.default || 'Ollama') : `${llmProvider} · ${llmModel || 'default'}`}
            </div>
            <div className="dash-card-sub">
              {llmProvider !== 'ollama' ? 'Hosted model' : ollama === null ? 'Checking Ollama…'
                : ollama.available ? `Running locally · ${(ollama.models || []).filter(m => m.installed).length} models installed` : 'Ollama is not running'}
            </div>
            <div className="dash-model-speed">
              <div className="dash-big">{qstats?.avg_answer_ms ? `${(qstats.avg_answer_ms / 1000).toFixed(1)}s` : '—'}</div>
              <div className="dash-card-sub">
                {qstats?.avg_answer_ms ? `average answer, last ${qstats.answers_timed} questions` : 'no answers timed yet'}
              </div>
            </div>
          </div>
        </div>

        <div className="dash-insights">
          <ContinueCard history={history} onReplay={h => replayQuery(h.question, h.table_name)}
            onOpen={t => goQueryWith(t)} onAll={() => navigate('/history')} />
          <HealthCard datasets={allDatasets} onProfile={goProfileWith} />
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

// ── small helpers for the cards ─────────────────────────────────────────────
const DAY = 86400000;

function todayLabel() {
  return new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

// Running total per day over the last `days` days, from creation dates.
function cumulative(dates, days = 28) {
  const times = dates.map(parseDate).filter(Boolean).map(d => d.getTime()).sort((a, b) => a - b);
  const end = Date.now();
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const cutoff = end - i * DAY;
    out.push(times.filter(t => t <= cutoff).length);
  }
  return out;
}

function deltaText(dates, verb) {
  const week = Date.now() - 7 * DAY;
  const n = dates.map(parseDate).filter(d => d && d.getTime() >= week).length;
  return n ? `+${n} ${verb} this week` : `none ${verb} this week`;
}

const weekSum = perDay => (perDay || []).slice(-7).reduce((s, d) => s + d.count, 0);

function activitySummary(perDay) {
  if (!perDay?.length) return 'Questions per day';
  const total = perDay.reduce((s, d) => s + d.count, 0);
  if (!total) return `No questions in the last ${perDay.length} days`;
  const best = perDay.reduce((a, b) => (b.count > a.count ? b : a));
  return `${total} questions in the last ${perDay.length} days · busiest ${shortDate(best.day)} (${best.count})`;
}

function relativeTime(s) {
  const d = parseDate(s);
  if (!d) return '';
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? '' : 's'} ago`;
  const days = Math.round(hrs / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

// A tiny line (or bars) showing the shape of a number over time.
function Sparkline({ values, color, bars }) {
  if (!values || values.length < 2) return <div className="spark" />;
  const w = 120, h = 34, max = Math.max(...values, 1), min = bars ? 0 : Math.min(...values);
  const y = v => h - 3 - ((v - min) / (max - min || 1)) * (h - 6);
  if (bars) {
    const bw = w / values.length;
    return (
      <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
        {values.map((v, i) => (
          <rect key={i} x={i * bw + 1} y={y(v)} width={Math.max(1, bw - 2)} height={Math.max(1.5, h - 3 - y(v))}
            rx="1.5" fill={color} opacity={i === values.length - 1 ? 1 : 0.55} />
        ))}
      </svg>
    );
  }
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${y(v)}`).join(' ');
  const id = `sg-${color.replace('#', '')}`;
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.28" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,${h} ${pts} ${w},${h}`} fill={`url(#${id})`} />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// Questions per day: thin rounded bars, today highlighted, hover for the day.
function ActivityChart({ days }) {
  const [hover, setHover] = useState(null);
  if (!days.length) return <div className="activity-empty">Loading…</div>;
  const max = Math.max(...days.map(d => d.count), 1);
  const h = 130;
  const shown = hover ?? days.length - 1;
  return (
    <div className="activity" onMouseLeave={() => setHover(null)}>
      <div className="activity-readout">
        <b>{days[shown].count}</b> {days[shown].count === 1 ? 'question' : 'questions'}
        <span> · {hover === null ? 'today' : shortDate(days[shown].day)}</span>
      </div>
      <div className="activity-bars" style={{ height: h }}>
        {days.map((d, i) => (
          <div key={d.day} className={`activity-col${i === days.length - 1 ? ' today' : ''}${hover === i ? ' on' : ''}`}
            onMouseEnter={() => setHover(i)} title={`${shortDate(d.day)}: ${d.count}`}>
            <i style={{ height: `${d.count ? Math.max(6, (d.count / max) * 100) : 3}%` }} className={d.count ? '' : 'zero'} />
          </div>
        ))}
      </div>
      <div className="activity-axis">
        <span>{shortDate(days[0].day)}</span>
        <span>{shortDate(days[Math.floor(days.length / 2)].day)}</span>
        <span>Today</span>
      </div>
    </div>
  );
}

function ContinueCard({ history, onReplay, onOpen, onAll }) {
  const last = history[0];
  const earlier = history.slice(1, 4);
  return (
    <div className="dash-card dash-continue">
      <div className="dash-card-head">
        <div className="dash-card-title">Pick up where you left off</div>
        {history.length > 0 && <button className="dash-link" onClick={onAll}>All history →</button>}
      </div>
      {last ? (
        <>
          <div className="continue-q">“{last.question || 'Direct SQL'}”</div>
          <div className="continue-meta">
            {last.table_name && <span className="recent-table">{last.table_name}</span>}
            <span>{num(last.row_count)} {last.row_count === 1 ? 'row' : 'rows'}</span>
            <span>{relativeTime(last.created_at)}</span>
          </div>
          <div className="continue-sql">{last.sql_query}</div>
          <div className="continue-actions">
            <button className="btn btn-primary btn-sm" onClick={() => onReplay(last)}>Ask it again</button>
            {last.table_name && <button className="btn btn-ghost btn-sm" onClick={() => onOpen(last.table_name)}>Open {last.table_name}</button>}
          </div>
          {earlier.length > 0 && (
            <div className="continue-earlier">
              <div className="continue-earlier-title">Earlier</div>
              {earlier.map((h, i) => (
                <button key={i} className="continue-row" onClick={() => onReplay(h)}>
                  <span className="continue-row-q">{h.question || 'Direct SQL'}</span>
                  <span className="continue-row-meta">{h.table_name} · {relativeTime(h.created_at)}</span>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="dash-card-sub">Your last question will appear here.</div>
      )}
    </div>
  );
}

// Datasets that need a look: low quality scores, or an import link that
// carries an access token in its address.
function HealthCard({ datasets, onProfile }) {
  const issues = [];
  datasets.forEach(d => {
    if (/[?&](token|key|sig|signature|access_token)=/i.test(d.name || '')) {
      issues.push({ d, kind: 'token', level: 'warn', text: 'Its import link contains an access token. Re-import it without the token.' });
    }
    const q = d.data_quality_score;
    if (q !== null && q !== undefined && q < 80) {
      issues.push({ d, kind: 'quality', level: q < 60 ? 'bad' : 'warn', text: `Quality ${Math.round(q)}%: some values are missing or inconsistent.` });
    }
  });
  // Tokens first (a security matter), then the lowest quality scores.
  const rank = x => (x.kind === 'token' ? -1 : x.d.data_quality_score ?? 100);
  issues.sort((a, b) => rank(a) - rank(b));
  const shown = issues.slice(0, 4);
  return (
    <div className="dash-card dash-health">
      <div className="dash-card-head">
        <div className="dash-card-title">Data health</div>
        <span className={`health-pill ${issues.length ? 'warn' : 'ok'}`}>
          {issues.length ? `${issues.length} to check` : 'All good'}
        </span>
      </div>
      {shown.length === 0 ? (
        <div className="dash-card-sub">Every dataset scores 80% or more, and no import links carry tokens. ✓</div>
      ) : (
        <div className="health-list">
          {shown.map((x, i) => (
            <button key={i} className="health-item" onClick={() => onProfile(x.d.table_name)}>
              <i className={x.level} />
              <span className="health-main">
                <span className="health-name">{x.d.table_name}</span>
                <span className="health-text">{x.text}</span>
              </span>
              <span className="health-go">Profile →</span>
            </button>
          ))}
          {issues.length > shown.length && <div className="dash-card-sub">+{issues.length - shown.length} more</div>}
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, sub, accent, spark, bars }) {
  return (
    <div className="stat-card" style={{ '--accent': accent }}>
      <div className="stat-top">
        <div>
          <div className="stat-label">{label}</div>
          <div className="stat-value">{num(value)}</div>
        </div>
        <Sparkline values={spark} color={accent} bars={bars} />
      </div>
      <div className="stat-sub">{sub}</div>
    </div>
  );
}
