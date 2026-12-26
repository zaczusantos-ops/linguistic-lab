import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  FileUp,
  GitCompare,
  Layers,
  Scissors,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  CatalogEntry,
  OlympiadCode,
  ProblemStatus,
  ProblemType,
} from '../types/problem';
import { OLYMPIADS, PROBLEM_TYPE_META, STATUS_META } from '../data/constants';

interface HomeViewProps {
  entries: CatalogEntry[];
  lastProblemEntry: CatalogEntry | null;
  getStatus: (id: string) => ProblemStatus;
  onSelectProblem: (id: string) => void;
  onDeleteCustom: (id: string) => void;
  onOpenImport: () => void;
}

const MODE_CARDS: Array<{
  type: ProblemType;
  title: string;
  summary: string;
  icon: typeof Scissors;
}> = [
  {
    type: 'rosetta',
    title: 'Rosetta Stone',
    summary:
      'Click between letters to slice morphemes, paint categories with corpus-wide propagation, and sort in reverse alphabetical order.',
    icon: Scissors,
  },
  {
    type: 'kibuzi',
    title: 'Kibuzi / Match',
    summary:
      'Drag scrambled cards together to form pairs, lock confirmed matches out of the way, flag hypotheses, and cluster by color.',
    icon: Layers,
  },
  {
    type: 'numerals',
    title: 'Numeral Systems',
    summary:
      'Annotate deduced values and base/cycle markers (×20, +15, +5) inline above each numeral term across arithmetic equations.',
    icon: Calculator,
  },
  {
    type: 'phonology',
    title: 'Phonology',
    summary:
      'Compare underlying and surface forms side-by-side with automatic character-level diffs and reverse-order coda or suffix sorting.',
    icon: GitCompare,
  },
];

export function HomeView({
  entries,
  lastProblemEntry,
  getStatus,
  onSelectProblem,
  onDeleteCustom,
  onOpenImport,
}: HomeViewProps) {
  const [olympiadFilter, setOlympiadFilter] = useState<'All' | OlympiadCode>('All');
  const [typeFilter, setTypeFilter] = useState<'all' | ProblemType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ProblemStatus>('all');
  const [yearFilter, setYearFilter] = useState<'all' | number>('all');
  const [search, setSearch] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(48);

  const availableYears = useMemo(
    () => Array.from(new Set(entries.map((e) => e.year))).sort((a, b) => b - a),
    [entries]
  );

  const stats = useMemo(() => {
    let inProgress = 0;
    let solved = 0;
    for (const e of entries) {
      const st = getStatus(e.id);
      if (st === 'in_progress') inProgress++;
      if (st === 'solved') solved++;
    }
    return { total: entries.length, inProgress, solved };
  }, [entries, getStatus]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (olympiadFilter !== 'All' && entry.olympiad !== olympiadFilter) {
        return false;
      }
      if (typeFilter !== 'all' && entry.type !== typeFilter) {
        return false;
      }
      if (statusFilter !== 'all' && getStatus(entry.id) !== statusFilter) {
        return false;
      }
      if (yearFilter !== 'all' && entry.year !== yearFilter) {
        return false;
      }
      if (q) {
        const hay = `${entry.title} ${entry.language} ${entry.olympiad} ${entry.year} ${entry.round || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, olympiadFilter, typeFilter, statusFilter, yearFilter, search, getStatus]);

  const visibleEntries = useMemo(
    () => filtered.slice(0, visibleLimit),
    [filtered, visibleLimit]
  );

  const primaryEntry = lastProblemEntry || entries[0] || null;
  const hasResumeProgress =
    lastProblemEntry && getStatus(lastProblemEntry.id) !== 'not_started';

  return (
    <div className="home-container">
      {/* Masthead */}
      <section className="home-masthead">
        <div className="home-overline mono">
          LINGUISTICS OLYMPIAD FIELD WORKBENCH · IOL · APLO · NACLO · UKLO · ONLING · HKLO · PLO · OBL
        </div>
        <h1 className="home-title">Linguistic Lab</h1>
        <p className="home-lead">
          A tactile digital desk for solving Linguistics Olympiad problems without
          rewriting words by hand. Slice morphemes on click, pair scrambled
          paradigms, annotate numeral cycles, and inspect phonological
          alternations with a live glossary and IPA rulebook.
        </p>

        <div className="home-actions">
          {primaryEntry && (
            <button
              type="button"
              className="btn btn-primary home-btn-lg"
              onClick={() => onSelectProblem(primaryEntry.id)}
            >
              {hasResumeProgress
                ? `Continue: ${primaryEntry.olympiad} ${primaryEntry.year}`
                : 'Open First Problem'}
              <ArrowRight size={15} strokeWidth={1.5} />
            </button>
          )}
          <button
            type="button"
            className="btn home-btn-lg"
            onClick={onOpenImport}
          >
            <FileUp size={15} strokeWidth={1.5} />
            Import PDF / LaTeX / Paste
          </button>
        </div>
      </section>

      {/* Archival Ledger Strip */}
      <section className="home-ledger" aria-label="Archive summary">
        <div className="ledger-cell">
          <span className="ledger-label">Archive Problems</span>
          <span className="ledger-value mono">{stats.total}</span>
        </div>
        <div className="ledger-cell">
          <span className="ledger-label">In Progress</span>
          <span className="ledger-value mono">{stats.inProgress}</span>
        </div>
        <div className="ledger-cell">
          <span className="ledger-label">Solved</span>
          <span className="ledger-value mono">{stats.solved}</span>
        </div>
        <div className="ledger-cell">
          <span className="ledger-label">Storage</span>
          <span className="ledger-value mono" style={{ fontSize: 13 }}>
            100% Local · Auto-Saved
          </span>
        </div>
      </section>

      {/* Problem Archive Browser */}
      <section className="home-section">
        <div className="home-section-header">
          <div>
            <h2 className="home-section-title">Problem Archive</h2>
            <p className="home-section-sub">
              Select any problem to launch the interactive workbench, or import a
              local PDF / LaTeX sheet.
            </p>
          </div>
          <span className="mono" style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
            Showing {filtered.length} of {entries.length}
          </span>
        </div>

        <div className="home-filter-bar">
          <div className="filter-pills">
            {OLYMPIADS.map((code) => (
              <button
                key={code}
                type="button"
                className={`filter-pill ${olympiadFilter === code ? 'active' : ''}`}
                onClick={() => {
                  setOlympiadFilter(code);
                  setVisibleLimit(48);
                }}
              >
                {code}
              </button>
            ))}
          </div>

          <div className="home-filter-controls">
            <select
              className="field-select field-select-compact"
              value={yearFilter}
              onChange={(e) => {
                setYearFilter(e.target.value === 'all' ? 'all' : Number(e.target.value));
                setVisibleLimit(48);
              }}
              aria-label="Filter archive by year"
            >
              <option value="all">All Years</option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>

            <select
              className="field-select field-select-compact"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as 'all' | ProblemType);
                setVisibleLimit(48);
              }}
              aria-label="Filter archive by format"
            >
              <option value="all">All Formats</option>
              {(Object.keys(PROBLEM_TYPE_META) as ProblemType[]).map((t) => (
                <option key={t} value={t}>
                  {PROBLEM_TYPE_META[t].label}
                </option>
              ))}
            </select>

            <select
              className="field-select field-select-compact"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | ProblemStatus)
              }
              aria-label="Filter archive by status"
            >
              <option value="all">All Status</option>
              {(Object.keys(STATUS_META) as ProblemStatus[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS_META[s].label}
                </option>
              ))}
            </select>

            <div style={{ position: 'relative', width: 200 }}>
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
                style={{ paddingLeft: 26, height: 30, fontSize: 12.5 }}
                placeholder="Search title or language..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            No problems match the current filters. Reset filters or import a new
            problem.
          </div>
        ) : (
          <div className="home-problem-grid">
            {visibleEntries.map((entry) => {
              const st = getStatus(entry.id);
              return (
                <article
                  key={entry.id}
                  className="home-problem-card"
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectProblem(entry.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectProblem(entry.id);
                    }
                  }}
                >
                  <div className="home-problem-card-top">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span className="tag tag-terracotta">
                        {entry.olympiad} {entry.year}
                        {entry.problem_number ? ` #${entry.problem_number}` : ''}
                      </span>
                      <span className="tag">
                        {PROBLEM_TYPE_META[entry.type].label}
                      </span>
                      {entry.isCustom && <span className="tag">Local</span>}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span
                        className={`status-dot ${st}`}
                        title={STATUS_META[st].label}
                      />
                      <span
                        className="mono"
                        style={{ fontSize: 11, color: 'var(--ink-secondary)' }}
                      >
                        {STATUS_META[st].label}
                      </span>
                    </div>
                  </div>

                  <h3 className="home-problem-card-title">{entry.title}</h3>

                  <div className="home-problem-card-footer">
                    <span className="home-problem-lang">
                      {entry.language}
                      {entry.round ? ` · ${entry.round}` : ` · ${entry.difficulty}`}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {entry.isCustom && (
                        <button
                          type="button"
                          className="btn btn-icon btn-ghost"
                          style={{ width: 24, height: 24 }}
                          title="Delete local problem"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteCustom(entry.id);
                          }}
                        >
                          <Trash2 size={12} strokeWidth={1.5} />
                        </button>
                      )}
                      <span className="home-open-cue">
                        Open
                        <ArrowRight size={13} strokeWidth={1.5} />
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {filtered.length > visibleLimit && (
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 16 }}>
            <button
              type="button"
              className="btn"
              onClick={() => setVisibleLimit((n) => n + 48)}
            >
              Load more ({filtered.length - visibleLimit} remaining)
            </button>
          </div>
        )}
      </section>

      {/* Four Interactive Modes Index */}
      <section className="home-section" style={{ marginTop: 32 }}>
        <div className="home-section-header">
          <div>
            <h2 className="home-section-title">Workbench Modes</h2>
            <p className="home-section-sub">
              Each problem format adapts the desk to the linguistic operations it
              actually requires.
            </p>
          </div>
        </div>

        <div className="home-modes-grid">
          {MODE_CARDS.map((mode) => {
            const Icon = mode.icon;
            const example = entries.find((e) => e.type === mode.type);
            return (
              <div key={mode.type} className="home-mode-card">
                <div className="home-mode-icon-row">
                  <Icon size={16} strokeWidth={1.5} color="var(--accent-terracotta)" />
                  <h3 className="home-mode-title">{mode.title}</h3>
                </div>
                <p className="home-mode-summary">{mode.summary}</p>
                {example && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ marginTop: 'auto', alignSelf: 'flex-start' }}
                    onClick={() => onSelectProblem(example.id)}
                  >
                    Try {example.olympiad} {example.year}
                    <ArrowRight size={12} strokeWidth={1.5} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
