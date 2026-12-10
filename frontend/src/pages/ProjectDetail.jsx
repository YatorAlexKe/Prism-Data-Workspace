import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { API } from '../api.js';
import { useApp } from '../AppContext.jsx';
import SavedQueryRow from '../components/SavedQueryRow.jsx';
import { openSavedQuery, shortDate } from '../savedQueries.js';

// One project's page: its saved queries grouped by dataset. "/projects/unfiled"
// shows the saved queries that are in no project.
export default function ProjectDetail() {
  const { projectId } = useParams();
  const isUnfiled = projectId === 'unfiled';
  const navigate = useNavigate();
  const app = useApp();

  const [project, setProject] = useState(null);
  const [projects, setProjects] = useState([]);
  const [queries, setQueries] = useState([]);
  const [status, setStatus] = useState('loading'); // loading | ready | missing
  const [search, setSearch] = useState('');

  const reload = useCallback(async () => {
    try {
      const [pRes, listRes, qRes] = await Promise.all([
        isUnfiled ? Promise.resolve(null) : fetch(`${API}/projects/${encodeURIComponent(projectId)}`),
        fetch(`${API}/projects`),
        fetch(`${API}/queries/saved`),
      ]);
      if (pRes && !pRes.ok) { setStatus('missing'); return; }
      setProject(pRes ? await pRes.json() : null);
      setProjects((await listRes.json()).projects || []);
      setQueries((await qRes.json()).queries || []);
      setStatus('ready');
    } catch (e) { setStatus('missing'); }
  }, [projectId, isUnfiled]);

  useEffect(() => { setStatus('loading'); reload(); }, [reload]);

  const mine = useMemo(() => {
    const id = isUnfiled ? null : Number(projectId);
    const q = search.trim().toLowerCase();
    return queries
      .filter(x => (x.project_id ?? null) === id)
      .filter(x => !q || [x.name, x.question, x.table_name, x.sql_query].some(s => (s || '').toLowerCase().includes(q)));
  }, [queries, projectId, isUnfiled, search]);

  const total = queries.filter(x => (x.project_id ?? null) === (isUnfiled ? null : Number(projectId))).length;

  // Group by dataset so related questions sit together (newest first inside).
  const groups = useMemo(() => {
    const m = new Map();
    mine.forEach(q => { if (!m.has(q.table_name)) m.set(q.table_name, []); m.get(q.table_name).push(q); });
    return [...m.entries()];
  }, [mine]);

  const tableNames = new Set(app.allDatasets.map(d => d.table_name));
  const projectDatasets = isUnfiled ? [] : app.allDatasets.filter(d => d.project_id === Number(projectId));

  const moveQuery = async (id, pid) => {
    await fetch(`${API}/queries/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project_id: pid }),
    });
    reload();
  };
  const deleteQuery = async (q) => {
    if (!window.confirm(`Delete the saved query "${q.name}"?`)) return;
    await fetch(`${API}/queries/${q.id}`, { method: 'DELETE' });
    reload();
  };
  const deleteProject = async () => {
    if (!project) return;
    const msg = `Delete the project "${project.name}"?` +
      (total ? `\n\nIts ${total} saved ${total === 1 ? 'query' : 'queries'} will be kept and moved to Unfiled.` : '');
    if (!window.confirm(msg)) return;
    await fetch(`${API}/projects/${project.id}`, { method: 'DELETE' });
    navigate('/projects');
  };

  if (status === 'missing') {
    return (
      <div className="page active"><div className="projects-page">
        <div className="pj-empty">
          <div className="pj-empty-title">Project not found</div>
          <div>It may have been deleted.</div>
          <button className="btn btn-ghost" onClick={() => navigate('/projects')}>Back to Projects</button>
        </div>
      </div></div>
    );
  }

  const name = isUnfiled ? 'Unfiled' : project?.name;
  const color = isUnfiled ? 'var(--border2)' : project?.color;

  return (
    <div className="page active">
      <div className="projects-page">
        <div className="pd-header" style={{ '--pcolor': color || 'var(--border2)' }}>
          <div className="pd-header-main">
            <div className="pd-name">{name || '…'}</div>
            <div className="pd-desc">
              {isUnfiled ? 'Saved queries that are not in any project. Use “No project” on a row to move one.' : (project?.description || 'No description')}
            </div>
            <div className="pd-stats">
              <span><b>{total}</b> saved {total === 1 ? 'query' : 'queries'}</span>
              {groups.length > 0 && <span><b>{groups.length}</b> {groups.length === 1 ? 'dataset' : 'datasets'}</span>}
              {project?.created_at && <span>Created {shortDate(project.created_at)}</span>}
            </div>
          </div>
          <div className="pd-header-actions">
            <button className="btn btn-primary btn-sm" onClick={() => navigate('/query')}>+ New query</button>
            {!isUnfiled && project && (
              <button className="btn btn-ghost btn-sm pd-delete" onClick={deleteProject}>Delete project</button>
            )}
          </div>
        </div>

        {projectDatasets.length > 0 && (
          <>
            <div className="section-title">Datasets in this project</div>
            <div className="pd-datasets">
              {projectDatasets.map(d => (
                <button key={d.table_name} className="pd-dataset" onClick={() => {
                  app.setSelectedTables([d.table_name]); app.setCurrentTable(d.table_name); navigate('/query');
                }}>{d.table_name}<span>{(d.row_count ?? 0).toLocaleString()} rows</span></button>
              ))}
            </div>
          </>
        )}

        {status === 'ready' && total === 0 ? (
          <div className="pj-empty">
            <div className="pj-empty-title">No saved queries here yet</div>
            <div>
              {isUnfiled
                ? 'Every saved query is in a project.'
                : <>Ask a question on the Query page, then click <b>+ Save</b> and pick <b>{name}</b>.</>}
            </div>
            {!isUnfiled && <button className="btn btn-primary" onClick={() => navigate('/query')}>Go to Query</button>}
          </div>
        ) : (
          <>
            {total > 4 && (
              <input
                className="pd-search"
                type="search"
                placeholder="Search saved queries…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                aria-label="Search saved queries"
              />
            )}
            {status === 'ready' && mine.length === 0 && (
              <div className="pj-empty pj-empty-sm">No saved queries match “{search}”.</div>
            )}
            {groups.map(([table, list]) => (
              <div key={table} className="pd-group">
                <div className="pd-group-head">
                  <span className="pd-group-table">{table}</span>
                  <span>{list.length} {list.length === 1 ? 'query' : 'queries'}</span>
                  {app.allDatasets.length > 0 && !tableNames.has(table) && (
                    <span className="pd-group-missing">dataset no longer imported</span>
                  )}
                </div>
                <div className="sq-list">
                  {list.map(q => (
                    <SavedQueryRow
                      key={q.id}
                      q={q}
                      projects={projects}
                      missingTable={app.allDatasets.length > 0 && !tableNames.has(q.table_name)}
                      onOpen={() => openSavedQuery(navigate, app, q)}
                      onMove={pid => moveQuery(q.id, pid)}
                      onDelete={() => deleteQuery(q)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
