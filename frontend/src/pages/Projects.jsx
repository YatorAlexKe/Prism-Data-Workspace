import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { API } from '../api.js';
import { useApp } from '../AppContext.jsx';
import NewProjectModal from '../components/NewProjectModal.jsx';
import SavedQueryRow from '../components/SavedQueryRow.jsx';
import { openSavedQuery, shortDate } from '../savedQueries.js';

const RECENT_COUNT = 6;

// Projects overview: one clickable card per project (plus "Unfiled" for
// saved queries in no project) and the most recently saved queries.
export default function Projects() {
  const navigate = useNavigate();
  const app = useApp();
  const [projects, setProjects] = useState([]);
  const [queries, setQueries] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [pRes, qRes] = await Promise.all([
        fetch(`${API}/projects`),
        fetch(`${API}/queries/saved`),
      ]);
      setProjects((await pRes.json()).projects || []);
      setQueries((await qRes.json()).queries || []);
    } catch (e) { }
    setLoaded(true);
  }, []);

  useEffect(() => { reload(); }, [reload]);

  const tableNames = new Set(app.allDatasets.map(d => d.table_name));
  const unfiled = queries.filter(q => q.project_id == null);

  const moveQuery = async (id, projectId) => {
    await fetch(`${API}/queries/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project_id: projectId }),
    });
    reload();
  };
  const deleteQuery = async (q) => {
    if (!window.confirm(`Delete the saved query "${q.name}"?`)) return;
    await fetch(`${API}/queries/${q.id}`, { method: 'DELETE' });
    reload();
  };

  return (
    <div className="page active">
      <div className="projects-page">
        <div className="pj-head">
          <div>
            <h1 className="page-title">Projects</h1>
            <div className="page-sub">Group saved queries by what they're for. Open a project to see its queries.</div>
          </div>
          <button className="btn btn-primary" onClick={() => setModalOpen(true)}>+ New Project</button>
        </div>

        {loaded && projects.length === 0 && unfiled.length === 0 ? (
          <div className="pj-empty">
            <div className="pj-empty-title">No projects yet</div>
            <div>Create a project, then save queries into it from the Query page with <b>+ Save</b>.</div>
            <button className="btn btn-primary" onClick={() => setModalOpen(true)}>Create a project</button>
          </div>
        ) : (
          <div className="project-grid">
            {projects.map(p => (
              <Link key={p.id} to={`/projects/${p.id}`} state={{ crumb: p.name }} className="project-card">
                <div className="project-color-bar" style={{ background: p.color }} />
                <div className="project-name">{p.name}</div>
                <div className="project-desc">{p.description || 'No description'}</div>
                <div className="project-meta">
                  <span><b>{p.query_count}</b> saved {p.query_count === 1 ? 'query' : 'queries'}</span>
                  {p.dataset_count > 0 && <span><b>{p.dataset_count}</b> datasets</span>}
                </div>
                <div className="project-foot">
                  <span>{p.last_saved_at ? `Last saved ${shortDate(p.last_saved_at)}` : 'Nothing saved yet'}</span>
                  <span className="project-open">Open →</span>
                </div>
              </Link>
            ))}
            {unfiled.length > 0 && (
              <Link to="/projects/unfiled" state={{ crumb: 'Unfiled' }} className="project-card project-card-unfiled">
                <div className="project-color-bar" style={{ background: 'var(--border2)' }} />
                <div className="project-name">Unfiled</div>
                <div className="project-desc">Saved queries that aren't in a project yet</div>
                <div className="project-meta">
                  <span><b>{unfiled.length}</b> saved {unfiled.length === 1 ? 'query' : 'queries'}</span>
                </div>
                <div className="project-foot">
                  <span>Move them into a project to keep things tidy</span>
                  <span className="project-open">Open →</span>
                </div>
              </Link>
            )}
          </div>
        )}

        {queries.length > 0 && (
          <>
            <div className="pj-section-head">
              <div className="section-title" style={{ margin: 0 }}>Recently saved</div>
              <span className="pj-hint">Click a query to open and re-run it</span>
            </div>
            <div className="sq-list">
              {queries.slice(0, RECENT_COUNT).map(q => (
                <SavedQueryRow
                  key={q.id}
                  q={q}
                  projects={projects}
                  showProject
                  missingTable={app.allDatasets.length > 0 && !tableNames.has(q.table_name)}
                  onOpen={() => openSavedQuery(navigate, app, q)}
                  onMove={pid => moveQuery(q.id, pid)}
                  onDelete={() => deleteQuery(q)}
                />
              ))}
            </div>
          </>
        )}
      </div>

      <NewProjectModal open={modalOpen} onClose={() => setModalOpen(false)} onCreated={reload} />
    </div>
  );
}
