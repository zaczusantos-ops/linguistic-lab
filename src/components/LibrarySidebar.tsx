import { useMemo, useState } from 'react';
import { ChevronLeft, FileUp, Search, Trash2 } from 'lucide-react';
import type {
  CatalogEntry,
  OlympiadCode,
  ProblemStatus,
  ProblemType,
} from '../types/problem';
import { OLYMPIADS, PROBLEM_TYPE_META, STATUS_META } from '../data/constants';

interface LibrarySidebarProps {
  entries: CatalogEntry[];
  activeProblemId: string;
  getStatus: (id: string) => ProblemStatus;
  onSelectProblem: (id: string) => void;
  onDeleteCustom: (id: string) => void;
  onOpenImport: () => void;
  onCollapse?: () => void;
}

export function LibrarySidebar({
  entries,
  activeProblemId,
  getStatus,
  onSelectProblem,
  onDeleteCustom,
  onOpenImport,
  onCollapse,
}: LibrarySidebarProps) {
  const [olympiadFilter, setOlympiadFilter] = useState<'All' | OlympiadCode>('All');
  const [typeFilter, setTypeFilter] = useState<'all' | ProblemType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ProblemStatus>('all');
  const [search, setSearch] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(80);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (olympiadFilter !== 'All' && entry.olympiad !== olympiadFilter) {
        return false;
      }
      if (typeFilter !== 'all' && entry.type !== typeFilter) {
        return false;
      }
      const st = getStatus(entry.id);
      if (statusFilter !== 'all' && st !== statusFilter) {
        return false;
      }
      if (q) {
        const hay = `${entry.title} ${entry.language} ${entry.olympiad} ${entry.year} ${entry.round || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, olympiadFilter, typeFilter, statusFilter, search, getStatus]);

  const visibleEntries = useMemo(
    () => filtered.slice(0, visibleLimit),
    [filtered, visibleLimit]
  );

  return (
    <aside className="sidebar-left" aria-label="Problem Library">
      <div className="sidebar-collapse-bar">
        <span className="sidebar-collapse-title">Library</span>
        {onCollapse && (
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            style={{ width: 24, height: 24 }}
            onClick={onCollapse}
            title="Collapse Library panel (Alt+[)"
            aria-label="Collapse library panel"
          >
            <ChevronLeft size={14} strokeWidth={1.5} />
          </button>
        )}
      </div>
      <div className="sidebar-section">
        <div className="sidebar-heading">
          <span>Olympiad</span>
          <span className="mono">{filtered.length}/{entries.length}</span>
        </div>

        <div className="filter-pills">
          {OLYMPIADS.map((code) => (
            <button
              key={code}
              type="button"
              className={`filter-pill ${olympiadFilter === code ? 'active' : ''}`}
              onClick={() => setOlympiadFilter(code)}
            >
              {code}
            </button>
          ))}
        </div>

        <div className="filter-row-grid">
          <select
            className="field-select"
            style={{ fontSize: 12, padding: '4px 6px' }}
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | ProblemType)}
            aria-label="Filter by format"
          >
            <option value="all">All Formats</option>
            {(Object.keys(PROBLEM_TYPE_META) as ProblemType[]).map((t) => (
              <option key={t} value={t}>
                {PROBLEM_TYPE_META[t].label}
              </option>
            ))}
          </select>

          <select
            className="field-select"
            style={{ fontSize: 12, padding: '4px 6px' }}
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | ProblemStatus)
            }
            aria-label="Filter by status"
          >
            <option value="all">All Status</option>
            {(Object.keys(STATUS_META) as ProblemStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_META[s].label}
              </option>
            ))}
          </select>
        </div>

        <div style={{ position: 'relative', marginTop: 8 }}>
          <Search
            size={13}
            strokeWidth={1.5}
            style={{
              position: 'absolute',
              left: 8,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--ink-muted)',
              pointerEvents: 'none',
            }}
          />
          <input
            type="text"
            className="field-input"
            style={{ paddingLeft: 26, height: 28, fontSize: 12.5 }}
            placeholder="Search language or title..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className="problem-list">
        {filtered.length === 0 ? (
          <div className="empty-state" style={{ margin: 4 }}>
            No problems match the selected filters.
          </div>
        ) : (
          <>
            {visibleEntries.map((entry) => {
              const st = getStatus(entry.id);
              const selected = entry.id === activeProblemId;
              return (
                <div
                  key={entry.id}
                  role="button"
                  tabIndex={0}
                  className={`problem-card ${selected ? 'selected' : ''}`}
                  onClick={() => onSelectProblem(entry.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectProblem(entry.id);
                    }
                  }}
                >
                  <div className="problem-card-meta">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span
                        className={`status-dot ${st}`}
                        title={STATUS_META[st].label}
                      />
                      <span className="tag">
                        {entry.olympiad} {entry.year}
                        {entry.problem_number ? ` #${entry.problem_number}` : ''}
                      </span>
                      {entry.isCustom && <span className="tag tag-terracotta">Local</span>}
                    </div>
                    <span className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                      {PROBLEM_TYPE_META[entry.type].shortLabel}
                    </span>
                  </div>

                  <div className="problem-card-title">{entry.title}</div>

                  <div className="problem-card-sub">
                    <span>{entry.language}</span>
                    {entry.isCustom && (
                      <button
                        type="button"
                        className="btn btn-icon btn-ghost"
                        style={{ width: 22, height: 22 }}
                        title="Remove locally imported problem"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteCustom(entry.id);
                        }}
                      >
                        <Trash2 size={12} strokeWidth={1.5} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {filtered.length > visibleLimit && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ margin: '6px 4px' }}
                onClick={() => setVisibleLimit((n) => n + 80)}
              >
                Show more ({filtered.length - visibleLimit} left)
              </button>
            )}
          </>
        )}
      </div>

      <div className="sidebar-footer">
        <button
          type="button"
          className="btn btn-primary"
          style={{ width: '100%' }}
          onClick={onOpenImport}
        >
          <FileUp size={14} strokeWidth={1.5} />
          Import PDF / LaTeX / Paste
        </button>
      </div>
    </aside>
  );
}
