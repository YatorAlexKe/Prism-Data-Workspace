import { Link, NavLink, useNavigate } from 'react-router-dom';
import Icon from './Icon.jsx';
import { useApp } from '../AppContext.jsx';

// Sidebar navigation + datasets list. Same DOM/class structure as the vanilla
// version — preserves all existing CSS selectors.
export default function Sidebar() {
  const { allDatasets, historyCount, currentTable, selectedTables, setSelectedTables, setCurrentTable } = useApp();
  const navigate = useNavigate();

  // Equivalent of the old goQueryWith(): select the dataset and route to the
  // query page. Sets currentTable so the schema panel knows what to load.
  const goQueryWith = (tableName) => {
    // A MySQL table can share its name with a local dataset, so also switch then.
    if (!selectedTables.includes(tableName) || sessionStorage.getItem('mysql_connection')) {
      setSelectedTables([tableName]);
      setCurrentTable(tableName);
    }
    navigate('/query');
  };

  return (
    <div className="sidebar">
      <Link to="/" className="sidebar-logo" title="Back to the welcome screen">
        <div className="logo-mark">P</div>
        <div className="logo-words">
          <div className="logo-text">Prism</div>
          <div className="logo-sub">Data workspace</div>
        </div>
      </Link>

      <nav className="sidebar-nav">
        <div className="nav-section-label">Workspace</div>
        <NavItem to="/dashboard" icon="dashboard" label="Dashboard" />
        <NavItem to="/ingest" icon="upload" label="Import Data" />
        <NavItem to="/query" icon="query" label="Query" />
        <NavItem to="/profile" icon="profile" label="Profile" />

        <div className="nav-section-label">Organize</div>
        <NavItem to="/projects" icon="projects" label="Projects" />
        <NavItem to="/connections" icon="connections" label="Connections" />
        <NavItem to="/history" icon="history" label="History" badge={historyCount} />
      </nav>

      <div className="sidebar-datasets">
        <div className="nav-section-label nav-section-label-ds">
          <Icon name="database" size={13} /> Datasets <span className="nav-section-count">{allDatasets.length}</span>
        </div>
        <div id="sidebar-datasets-list">
          {allDatasets.length === 0 ? (
            <div className="dataset-empty">No datasets yet</div>
          ) : (
            allDatasets.map(d => (
              <div
                key={d.table_name}
                className={`dataset-item ${currentTable === d.table_name ? 'active' : ''}`}
                onClick={() => goQueryWith(d.table_name)}
              >
                <div className="dataset-dot"></div>
                <span className="dataset-name">{d.table_name}</span>
                <span className="dataset-rows">{(d.row_count ?? 0).toLocaleString()}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function NavItem({ to, icon, label, badge }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
    >
      <Icon name={icon} size={17} className="nav-icon" />
      <span className="nav-label">{label}</span>
      {badge !== undefined && <span className="nav-badge">{badge}</span>}
    </NavLink>
  );
}
