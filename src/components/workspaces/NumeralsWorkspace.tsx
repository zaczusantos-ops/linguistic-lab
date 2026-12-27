import { useMemo, useState } from 'react';
import { Calculator, Eraser, X } from 'lucide-react';
import type { NumeralsProblem } from '../../types/problem';
import type { ProblemWorkspaceState } from '../../types/workspace';
import { NUMERAL_BASE_PRESETS } from '../../data/constants';

interface NumeralsWorkspaceProps {
  problem: NumeralsProblem;
  state: ProblemWorkspaceState;
  onGrabText?: (text: string, opts?: { insert?: boolean; copy?: boolean }) => void;
  onUpdateState: (
    updater: (prev: ProblemWorkspaceState) => ProblemWorkspaceState
  ) => void;
}

interface ExpressionToken {
  text: string;
  isOperator: boolean;
}

const OPERATOR_REGEX = /^([+\-−×÷=()]+)$/;

function tokenizeExpression(expr: string): ExpressionToken[] {
  const parts = expr.split(/(\s+|[+\-−×÷=()])/g).filter((p) => p && !/^\s+$/.test(p));
  return parts.map((text) => ({
    text,
    isOperator: OPERATOR_REGEX.test(text),
  }));
}

export function NumeralsWorkspace({
  problem,
  state,
  onGrabText,
  onUpdateState,
}: NumeralsWorkspaceProps) {
  const [selectedTerm, setSelectedTerm] = useState<string | null>(null);

  const selectedKey = selectedTerm?.toLowerCase() || null;
  const selectedAnnotation = selectedKey
    ? state.numeralTermAnnotations[selectedKey]
    : undefined;

  const annotatedCount = useMemo(
    () =>
      Object.values(state.numeralTermAnnotations).filter(
        (v) => v.value.trim() || v.operator?.trim()
      ).length,
    [state.numeralTermAnnotations]
  );

  const updateTerm = (
    termKey: string,
    patch: { value?: string; operator?: string }
  ) => {
    onUpdateState((prev) => {
      const cur = prev.numeralTermAnnotations[termKey] || { value: '' };
      return {
        ...prev,
        numeralTermAnnotations: {
          ...prev.numeralTermAnnotations,
          [termKey]: { ...cur, ...patch },
        },
      };
    });
  };

  const clearTerm = (termKey: string) => {
    onUpdateState((prev) => {
      const next = { ...prev.numeralTermAnnotations };
      delete next[termKey];
      return { ...prev, numeralTermAnnotations: next };
    });
  };

  const updateLineNote = (entryId: string, note: string) => {
    onUpdateState((prev) => ({
      ...prev,
      numeralLineNotes: {
        ...prev.numeralLineNotes,
        [entryId]: note,
      },
    }));
  };

  return (
    <div>
      {/* Toolbar */}
      <div className="workbench-toolbar">
        <div className="toolbar-group">
          <Calculator size={14} strokeWidth={1.5} color="var(--accent-terracotta)" />
          <span style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
            Click any numeral word to annotate its deduced value and base/cycle marker.
            Annotations propagate to every identical term.
          </span>
        </div>
        <div className="toolbar-group mono" style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
          <span>Annotated terms: {annotatedCount}</span>
        </div>
      </div>

      {/* Inline Editor Bar for Selected Term */}
      {selectedTerm && selectedKey && (
        <div className="numeral-editor-bar">
          <span className="mono" style={{ fontWeight: 600, fontSize: 14 }}>
            {selectedTerm}
          </span>
          <input
            type="text"
            className="field-input mono"
            style={{ width: 110, height: 28, fontSize: 12.5 }}
            placeholder="Value (e.g. 20)"
            value={selectedAnnotation?.value || ''}
            onChange={(e) => updateTerm(selectedKey, { value: e.target.value })}
            autoFocus
          />
          <input
            type="text"
            className="field-input mono"
            style={{ width: 115, height: 28, fontSize: 12.5 }}
            placeholder="Cycle (e.g. ×20)"
            value={selectedAnnotation?.operator || ''}
            onChange={(e) => updateTerm(selectedKey, { operator: e.target.value })}
          />
          <div className="toolbar-group">
            {NUMERAL_BASE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`filter-pill ${
                  selectedAnnotation?.operator === preset ? 'active' : ''
                }`}
                onClick={() =>
                  updateTerm(selectedKey, {
                    operator:
                      selectedAnnotation?.operator === preset ? '' : preset,
                  })
                }
              >
                {preset}
              </button>
            ))}
          </div>
          <div className="toolbar-group" style={{ marginLeft: 'auto' }}>
            {selectedAnnotation && (
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => clearTerm(selectedKey)}
              >
                <Eraser size={13} strokeWidth={1.5} />
                Clear
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm btn-icon btn-ghost"
              onClick={() => setSelectedTerm(null)}
            >
              <X size={14} strokeWidth={1.5} />
            </button>
          </div>
        </div>
      )}

      {/* Equations / Numeral Items */}
      <div className="numerals-list">
        {problem.corpus.entries.map((entry, idx) => {
          const tokens = tokenizeExpression(entry.expression);
          return (
            <div key={entry.id} className="numeral-card">
              <div className="numeral-card-header">
                <div className="toolbar-group">
                  <span className="tag">{idx + 1}</span>
                  {entry.hint && (
                    <span style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>
                      {entry.hint}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  className="field-input mono"
                  style={{ width: 170, height: 24, fontSize: 11.5, padding: '2px 7px' }}
                  placeholder="Check (e.g. 20 + 10 = 30)"
                  value={state.numeralLineNotes[entry.id] || ''}
                  onChange={(e) => updateLineNote(entry.id, e.target.value)}
                />
              </div>

              <div className="numeral-expression">
                {tokens.map((tok, tIdx) => {
                  if (tok.isOperator) {
                    return (
                      <span key={tIdx} className="numeral-operator">
                        {tok.text}
                      </span>
                    );
                  }
                  const key = tok.text.toLowerCase();
                  const ann = state.numeralTermAnnotations[key];
                  const hasAnnotation = Boolean(ann?.value || ann?.operator);
                  const isActive = selectedKey === key;

                  return (
                    <div key={tIdx} className="numeral-token-box">
                      <span
                        className={`numeral-annotation-badge ${
                          hasAnnotation ? 'filled' : ''
                        }`}
                      >
                        {ann?.value && <span>{ann.value}</span>}
                        {ann?.operator && (
                          <span
                            style={{
                              color: ann?.value
                                ? 'var(--tag-slate)'
                                : 'var(--accent-terracotta)',
                            }}
                          >
                            {ann.operator}
                          </span>
                        )}
                        {!hasAnnotation && <span style={{ opacity: 0.35 }}>?</span>}
                      </span>
                      <button
                        type="button"
                        className={`numeral-word-btn ${isActive ? 'active' : ''}`}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('text/plain', tok.text);
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        onClick={(e) => {
                          if (e.altKey && onGrabText) {
                            e.preventDefault();
                            onGrabText(tok.text, { insert: true, copy: true });
                            return;
                          }
                          setSelectedTerm((prev) =>
                            prev?.toLowerCase() === key ? null : tok.text
                          );
                        }}
                        title="Click to annotate · Alt+Click or drag onto answer box"
                      >
                        {tok.text}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
