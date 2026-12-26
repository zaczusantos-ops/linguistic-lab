import {
  Check,
  Download,
  FileUp,
  Home,
  PanelLeft,
  PanelRight,
  Pencil,
} from 'lucide-react';
import type { Problem, ProblemStatus } from '../types/problem';
import { STATUS_META } from '../data/constants';

interface HeaderProps {
  view: 'home' | 'workbench';
  activeProblem: Problem | null;
  status: ProblemStatus;
  leftOpen: boolean;
  rightOpen: boolean;
  rosettaEditMode?: boolean;
  onGoHome: () => void;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onToggleRosettaEditMode?: () => void;
  onChangeStatus: (status: ProblemStatus) => void;
  onOpenImport: () => void;
  onExportMarkdown: () => void;
}

export function Header({
  view,
  activeProblem,
  status,
  leftOpen,
  rightOpen,
  rosettaEditMode = false,
  onGoHome,
  onToggleLeft,
  onToggleRight,
  onToggleRosettaEditMode,
  onChangeStatus,
  onOpenImport,
  onExportMarkdown,
}: HeaderProps) {
  return (
    <header className="app-header">
      <div className="header-left">
        {view === 'workbench' && (
          <button
            type="button"
            className={`btn btn-icon btn-ghost ${leftOpen ? 'btn-active' : ''}`}
            onClick={onToggleLeft}
            title={leftOpen ? 'Hide library sidebar' : 'Show library sidebar'}
            aria-label="Toggle library sidebar"
          >
            <PanelLeft size={16} strokeWidth={1.5} />
          </button>
        )}

        <button
          type="button"
          className="brand-mark brand-mark-btn"
          onClick={onGoHome}
          title="Return to Linguistic Lab Home"
        >
          <span className="brand-title">Linguistic Lab</span>
          <span className="brand-subtitle">Field Workbench</span>
        </button>

        {view === 'workbench' && activeProblem && (
          <div className="header-breadcrumb">
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={onGoHome}
              title="Back to Archive Home"
            >
              <Home size={13} strokeWidth={1.5} />
              Archive
            </button>
            <span style={{ color: 'var(--border-strong)' }}>/</span>
            <span className="tag tag-terracotta">
              {activeProblem.olympiad} {activeProblem.year}
            </span>
            <span className="header-problem-title">{activeProblem.title}</span>
          </div>
        )}
      </div>

      <div className="header-right">
        {view === 'workbench' && activeProblem && (
          <select
            className="field-select field-select-compact"
            value={status}
            onChange={(e) => onChangeStatus(e.target.value as ProblemStatus)}
            aria-label="Problem status"
            title="Set problem progress status"
          >
            {(Object.keys(STATUS_META) as ProblemStatus[]).map((st) => (
              <option key={st} value={st}>
                {STATUS_META[st].label}
              </option>
            ))}
          </select>
        )}

        {view === 'workbench' && activeProblem?.type === 'rosetta' && onToggleRosettaEditMode && (
          <button
            type="button"
            className={`btn ${rosettaEditMode ? 'btn-primary' : ''}`}
            onClick={onToggleRosettaEditMode}
            title={
              rosettaEditMode
                ? 'Finish editing Rosetta Stone sentences'
                : 'Edit Rosetta Stone sentences to fix PDF extraction issues'
            }
          >
            {rosettaEditMode ? (
              <>
                <Check size={14} strokeWidth={1.5} />
                Done Editing
              </>
            ) : (
              <>
                <Pencil size={14} strokeWidth={1.5} />
                Edit Mode
              </>
            )}
          </button>
        )}

        <button
          type="button"
          className="btn"
          onClick={onOpenImport}
          title="Import PDF, LaTeX (.tex), or pasted problem"
        >
          <FileUp size={14} strokeWidth={1.5} />
          Import PDF / LaTeX / Paste
        </button>

        {view === 'workbench' && (
          <>
            <button
              type="button"
              className="btn"
              onClick={onExportMarkdown}
              disabled={!activeProblem}
              title="Export glossary, rules, pairs, and answers as Markdown"
            >
              <Download size={14} strokeWidth={1.5} />
              Export MD
            </button>

            <button
              type="button"
              className={`btn btn-icon btn-ghost ${rightOpen ? 'btn-active' : ''}`}
              onClick={onToggleRight}
              title={
                rightOpen
                  ? 'Hide live analysis panel'
                  : 'Show live analysis panel'
              }
              aria-label="Toggle right analysis panel"
            >
              <PanelRight size={16} strokeWidth={1.5} />
            </button>
          </>
        )}
      </div>
    </header>
  );
}
