import { Link } from 'react-router-dom';
import { shortDate } from '../savedQueries.js';

// One saved query: click to open (re-run) it. Shared by the Projects
// overview and a project's own page.
export default function SavedQueryRow({ q, projects, missingTable, showProject, onOpen, onMove, onDelete }) {
  const project = projects.find(p => p.id === q.project_id);
  const stop = e => e.stopPropagation();

  return (
    <div
      className={`sq-row${missingTable ? ' sq-row-missing' : ''}`}
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={e => { if (e.key === 'Enter') onOpen(); }}
      title={missingTable ? `The dataset "${q.table_name}" is no longer imported` : 'Open and re-run this query'}
    >
      <div className="sq-main">
        <div className="sq-title">
          <span className="sq-name">{q.name}</span>
          {showProject && project && (
            <Link
              to={`/projects/${project.id}`}
              state={{ crumb: project.name }}
              className="sq-project"
              onClick={stop}
            >
              <i style={{ background: project.color }} />{project.name}
            </Link>
          )}
        </div>
        {q.question && <div className="sq-question">“{q.question}”</div>}
        <div className="sq-sql">{q.sql_query}</div>
      </div>

      <div className="sq-side">
        <div className="sq-facts">
          <span className={`sq-table${missingTable ? ' missing' : ''}`}>
            {q.table_name}{missingTable ? ' · missing' : ''}
          </span>
          <span>{(q.result_row_count ?? 0).toLocaleString()} {q.result_row_count === 1 ? 'row' : 'rows'}</span>
          <span>{shortDate(q.created_at)}</span>
        </div>
        <div className="sq-actions" onClick={stop}>
          <select
            className="sq-move"
            value={q.project_id ?? ''}
            onChange={e => onMove(e.target.value === '' ? null : Number(e.target.value))}
            aria-label={`Move ${q.name} to a project`}
          >
            <option value="">No project</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button className="sq-delete" onClick={onDelete} aria-label={`Delete ${q.name}`} title="Delete saved query">🗑</button>
        </div>
      </div>
    </div>
  );
}
