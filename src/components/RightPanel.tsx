import { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckSquare,
  ExternalLink,
  Eye,
  EyeOff,
  PenLine,
  Plus,
  Trash2,
} from 'lucide-react';
import type { Problem } from '../types/problem';
import type {
  MorphemeCategory,
  ProblemWorkspaceState,
} from '../types/workspace';
import {
  CATEGORY_BY_ID,
  IPA_QUICK_SYMBOLS,
  MORPHEME_CATEGORIES,
} from '../data/constants';
import { buildGlossaryRows } from '../utils/morpheme';

type PanelTab = 'glossary' | 'rules' | 'tasks';

interface RightPanelProps {
  problem: Problem;
  state: ProblemWorkspaceState;
  onUpdateState: (
    updater: (prev: ProblemWorkspaceState) => ProblemWorkspaceState
  ) => void;
}

export function RightPanel({ problem, state, onUpdateState }: RightPanelProps) {
  const [activeTab, setActiveTab] = useState<PanelTab>('glossary');
  const [ruleFormula, setRuleFormula] = useState('');
  const [ruleExplanation, setRuleExplanation] = useState('');
  const [manualMorpheme, setManualMorpheme] = useState('');
  const [manualCategory, setManualCategory] = useState<MorphemeCategory>('root');
  const [manualGloss, setManualGloss] = useState('');
  const [revealedTasks, setRevealedTasks] = useState<Record<string, boolean>>({});
  const [revealAll, setRevealAll] = useState(false);

  const formulaInputRef = useRef<HTMLInputElement | null>(null);
  const scratchpadRef = useRef<HTMLTextAreaElement | null>(null);
  const [lastFocusedRuleTarget, setLastFocusedRuleTarget] = useState<
    'formula' | 'scratchpad'
  >('formula');

  const glossaryRows = useMemo(
    () =>
      buildGlossaryRows(
        problem,
        state.cuts,
        state.morphemeTags,
        state.rosettaEntriesOverride
      ),
    [problem, state.cuts, state.morphemeTags, state.rosettaEntriesOverride]
  );

  const handleInsertIpa = (symbol: string) => {
    if (lastFocusedRuleTarget === 'scratchpad') {
      const el = scratchpadRef.current;
      const start = el?.selectionStart ?? state.scratchpad.length;
      const end = el?.selectionEnd ?? state.scratchpad.length;
      const next =
        state.scratchpad.slice(0, start) + symbol + state.scratchpad.slice(end);
      onUpdateState((prev) => ({ ...prev, scratchpad: next }));
      requestAnimationFrame(() => {
        if (el) {
          el.focus();
          el.setSelectionRange(start + symbol.length, start + symbol.length);
        }
      });
    } else {
      const el = formulaInputRef.current;
      const start = el?.selectionStart ?? ruleFormula.length;
      const end = el?.selectionEnd ?? ruleFormula.length;
      const next = ruleFormula.slice(0, start) + symbol + ruleFormula.slice(end);
      setRuleFormula(next);
      requestAnimationFrame(() => {
        if (el) {
          el.focus();
          el.setSelectionRange(start + symbol.length, start + symbol.length);
        }
      });
    }
  };

  const handleAddRule = () => {
    if (!ruleFormula.trim()) return;
    onUpdateState((prev) => ({
      ...prev,
      rules: [
        ...prev.rules,
        {
          id: `rule-${Date.now()}`,
          formula: ruleFormula.trim(),
          explanation: ruleExplanation.trim(),
        },
      ],
    }));
    setRuleFormula('');
    setRuleExplanation('');
  };

  const handleDeleteRule = (id: string) => {
    onUpdateState((prev) => ({
      ...prev,
      rules: prev.rules.filter((r) => r.id !== id),
    }));
  };

  const handleAddGlossaryEntry = () => {
    const key = manualMorpheme.trim().toLowerCase();
    if (!key) return;
    onUpdateState((prev) => ({
      ...prev,
      morphemeTags: {
        ...prev.morphemeTags,
        [key]: {
          category: manualCategory,
          gloss: manualGloss.trim(),
        },
      },
    }));
    setManualMorpheme('');
    setManualGloss('');
  };

  const handleUpdateGlossaryGloss = (morpheme: string, gloss: string) => {
    onUpdateState((prev) => {
      const cur = prev.morphemeTags[morpheme];
      if (!cur) return prev;
      return {
        ...prev,
        morphemeTags: {
          ...prev.morphemeTags,
          [morpheme]: { ...cur, gloss },
        },
      };
    });
  };

  const handleDeleteGlossaryRow = (morpheme: string) => {
    onUpdateState((prev) => {
      const next = { ...prev.morphemeTags };
      delete next[morpheme];
      return { ...prev, morphemeTags: next };
    });
  };

  const handleUpdateTaskAnswer = (taskId: string, answer: string) => {
    onUpdateState((prev) => ({
      ...prev,
      taskAnswers: {
        ...prev.taskAnswers,
        [taskId]: answer,
      },
    }));
  };

  const answeredCount = problem.tasks.filter((t) =>
    (state.taskAnswers[t.id] || '').trim()
  ).length;

  return (
    <aside className="sidebar-right" aria-label="Live Analysis Panel">
      <div className="panel-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'glossary'}
          className={`panel-tab ${activeTab === 'glossary' ? 'active' : ''}`}
          onClick={() => setActiveTab('glossary')}
        >
          <BookOpen size={13} strokeWidth={1.5} />
          Glossary ({glossaryRows.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'rules'}
          className={`panel-tab ${activeTab === 'rules' ? 'active' : ''}`}
          onClick={() => setActiveTab('rules')}
        >
          <PenLine size={13} strokeWidth={1.5} />
          Rules ({state.rules.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'tasks'}
          className={`panel-tab ${activeTab === 'tasks' ? 'active' : ''}`}
          onClick={() => setActiveTab('tasks')}
        >
          <CheckSquare size={13} strokeWidth={1.5} />
          Tasks ({answeredCount}/{problem.tasks.length})
        </button>
      </div>

      <div className="panel-body">
        {/* ==================== TAB 1: GLOSSARY ==================== */}
        {activeTab === 'glossary' && (
          <div>
            <div className="sidebar-heading">
              <span>Live Morpheme Glossary</span>
              <span className="mono">{glossaryRows.length} entries</span>
            </div>

            {glossaryRows.length === 0 ? (
              <div className="empty-state" style={{ marginBottom: 14 }}>
                Paint morphemes in the corpus to populate the glossary automatically,
                or add an entry below.
              </div>
            ) : (
              <table className="glossary-table" style={{ marginBottom: 14 }}>
                <thead>
                  <tr>
                    <th>Morpheme</th>
                    <th>Category</th>
                    <th>Gloss</th>
                    <th style={{ textAlign: 'right' }}>#</th>
                    <th style={{ width: 24 }} />
                  </tr>
                </thead>
                <tbody>
                  {glossaryRows.map((row) => {
                    const style = CATEGORY_BY_ID[row.category];
                    return (
                      <tr key={row.morpheme}>
                        <td
                          className="mono"
                          style={{ fontWeight: 600, color: style.color }}
                        >
                          {row.morpheme}
                        </td>
                        <td>
                          <span
                            className="tag"
                            style={{
                              background: style.tint,
                              borderColor: style.border,
                              color: style.color,
                              fontSize: 10,
                            }}
                          >
                            {row.category === 'custom' && row.customLabel
                              ? row.customLabel
                              : style.short}
                          </span>
                        </td>
                        <td>
                          <input
                            type="text"
                            className="glossary-inline-input"
                            placeholder="Add gloss..."
                            value={row.gloss}
                            onChange={(e) =>
                              handleUpdateGlossaryGloss(
                                row.morpheme,
                                e.target.value
                              )
                            }
                          />
                        </td>
                        <td
                          className="mono"
                          style={{
                            textAlign: 'right',
                            color: 'var(--ink-secondary)',
                          }}
                        >
                          {row.count}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-icon btn-ghost"
                            style={{ width: 22, height: 22 }}
                            onClick={() => handleDeleteGlossaryRow(row.morpheme)}
                            title="Remove morpheme tag"
                          >
                            <Trash2 size={12} strokeWidth={1.5} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {/* Quick Add Morpheme (useful in Kibuzi/Phonology/Numerals too) */}
            <div
              style={{
                border: '1px solid var(--border-hairline)',
                borderRadius: 'var(--radius-sm)',
                padding: 10,
                background: 'var(--bg-white)',
              }}
            >
              <div className="sidebar-heading">Add Morpheme Manually</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 6 }}>
                <input
                  type="text"
                  className="field-input mono"
                  style={{ height: 28, fontSize: 12.5 }}
                  placeholder="Morpheme (e.g. -tik)"
                  value={manualMorpheme}
                  onChange={(e) => setManualMorpheme(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddGlossaryEntry();
                  }}
                />
                <select
                  className="field-select"
                  style={{ height: 28, fontSize: 12, padding: '0 6px' }}
                  value={manualCategory}
                  onChange={(e) =>
                    setManualCategory(e.target.value as MorphemeCategory)
                  }
                >
                  {MORPHEME_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  className="field-input"
                  style={{ height: 28, fontSize: 12.5 }}
                  placeholder="Gloss (e.g. ABL 'from')"
                  value={manualGloss}
                  onChange={(e) => setManualGloss(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddGlossaryEntry();
                  }}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ height: 28 }}
                  onClick={handleAddGlossaryEntry}
                >
                  <Plus size={13} strokeWidth={1.5} />
                  Add
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: RULES & SCRATCHPAD ==================== */}
        {activeTab === 'rules' && (
          <div>
            <div className="sidebar-heading">
              <span>IPA &amp; Formal Notation Bar</span>
              <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>
                Click to insert
              </span>
            </div>
            <div className="ipa-bar">
              {IPA_QUICK_SYMBOLS.map((item) => (
                <button
                  key={item.symbol}
                  type="button"
                  className="ipa-btn"
                  title={item.title}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleInsertIpa(item.symbol)}
                >
                  {item.symbol}
                </button>
              ))}
            </div>

            <div className="sidebar-heading" style={{ marginTop: 12 }}>
              Formal Rules (A → B / X _ Y)
            </div>

            <div
              style={{
                border: '1px solid var(--border-hairline)',
                borderRadius: 'var(--radius-sm)',
                padding: 10,
                background: 'var(--bg-white)',
                marginBottom: 12,
              }}
            >
              <input
                ref={formulaInputRef}
                type="text"
                className="field-input mono"
                style={{ marginBottom: 6, fontSize: 13 }}
                placeholder="e.g. [-son, -cont] → [-voice] / _ #"
                value={ruleFormula}
                onFocus={() => setLastFocusedRuleTarget('formula')}
                onChange={(e) => setRuleFormula(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddRule();
                }}
              />
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  className="field-input"
                  style={{ fontSize: 12.5, height: 28 }}
                  placeholder="Condition / commentary (optional)"
                  value={ruleExplanation}
                  onChange={(e) => setRuleExplanation(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddRule();
                  }}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ height: 28 }}
                  onClick={handleAddRule}
                >
                  <Plus size={13} strokeWidth={1.5} />
                  Add
                </button>
              </div>
            </div>

            {state.rules.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                {state.rules.map((rule) => (
                  <div key={rule.id} className="rule-item">
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <div className="mono" style={{ fontSize: 13, fontWeight: 500 }}>
                        {rule.formula}
                      </div>
                      <button
                        type="button"
                        className="btn btn-icon btn-ghost"
                        style={{ width: 22, height: 22, flexShrink: 0 }}
                        onClick={() => handleDeleteRule(rule.id)}
                        title="Delete rule"
                      >
                        <Trash2 size={12} strokeWidth={1.5} />
                      </button>
                    </div>
                    {rule.explanation && (
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--ink-secondary)',
                          marginTop: 3,
                        }}
                      >
                        {rule.explanation}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="sidebar-heading">Field Scratchpad</div>
            <textarea
              ref={scratchpadRef}
              className="field-textarea mono"
              rows={9}
              style={{ fontSize: 12.5, lineHeight: 1.55, resize: 'vertical' }}
              placeholder="Write paradigms, hypotheses, vowel charts, or frequency counts..."
              value={state.scratchpad}
              onFocus={() => setLastFocusedRuleTarget('scratchpad')}
              onChange={(e) =>
                onUpdateState((prev) => ({ ...prev, scratchpad: e.target.value }))
              }
            />
          </div>
        )}

        {/* ==================== TAB 3: TASKS & CHECK ==================== */}
        {activeTab === 'tasks' && (
          <div>
            <div className="sidebar-heading">
              <span>Problem Tasks</span>
              {problem.solution && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  style={{ height: 22, fontSize: 11, textTransform: 'none', letterSpacing: 0 }}
                  onClick={() => setRevealAll((v) => !v)}
                >
                  {revealAll ? (
                    <>
                      <EyeOff size={12} strokeWidth={1.5} />
                      Hide All Answers
                    </>
                  ) : (
                    <>
                      <Eye size={12} strokeWidth={1.5} />
                      Reveal All Answers
                    </>
                  )}
                </button>
              )}
            </div>

            {problem.tasks.length === 0 ? (
              <div className="empty-state">
                No tasks defined for this problem.
              </div>
            ) : (
              problem.tasks.map((task) => {
                const expected = problem.solution?.answers?.[task.id];
                const isRevealed = revealAll || Boolean(revealedTasks[task.id]);
                const userAnswer = state.taskAnswers[task.id] || '';

                return (
                  <div key={task.id} className="task-item-card">
                    <div className="task-prompt">
                      <span className="tag" style={{ marginRight: 6 }}>
                        {task.label}
                      </span>
                      {task.prompt}
                    </div>
                    <textarea
                      className="field-textarea mono"
                      rows={2}
                      style={{ fontSize: 12.5, resize: 'vertical' }}
                      placeholder="Type your solution..."
                      value={userAnswer}
                      onChange={(e) =>
                        handleUpdateTaskAnswer(task.id, e.target.value)
                      }
                    />
                    {expected && (
                      <div style={{ marginTop: 6 }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          style={{ height: 24, fontSize: 11.5, padding: '0 6px' }}
                          onClick={() =>
                            setRevealedTasks((prev) => ({
                              ...prev,
                              [task.id]: !prev[task.id],
                            }))
                          }
                        >
                          {isRevealed ? (
                            <>
                              <EyeOff size={12} strokeWidth={1.5} />
                              Hide Answer
                            </>
                          ) : (
                            <>
                              <Eye size={12} strokeWidth={1.5} />
                              Reveal Answer / Check
                            </>
                          )}
                        </button>
                        {isRevealed && (
                          <div className="solution-box">
                            <div
                              style={{
                                fontSize: 10.5,
                                textTransform: 'uppercase',
                                letterSpacing: '0.06em',
                                color: 'var(--tag-moss)',
                                fontWeight: 600,
                                marginBottom: 2,
                              }}
                            >
                              Reference Solution
                            </div>
                            <div className="mono">{expected}</div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {problem.solution?.notes && revealAll && (
              <div className="solution-box" style={{ marginTop: 12 }}>
                <div
                  style={{
                    fontSize: 10.5,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    color: 'var(--tag-moss)',
                    fontWeight: 600,
                    marginBottom: 4,
                  }}
                >
                  Official Analysis Notes
                </div>
                <div className="mono" style={{ fontSize: 12, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
                  {problem.solution.notes}
                </div>
              </div>
            )}

            {problem.solution_pdf_url && (
              <div
                style={{
                  marginTop: 12,
                  padding: '10px 12px',
                  border: '1px solid var(--border-hairline)',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-white)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                  Official answer key (PDF)
                </span>
                <a
                  href={problem.solution_pdf_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-sm"
                  style={{ textDecoration: 'none' }}
                >
                  Open Solution PDF
                  <ExternalLink size={12} strokeWidth={1.5} />
                </a>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
