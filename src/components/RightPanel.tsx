import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  BookOpen,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  CornerDownLeft,
  ExternalLink,
  Eye,
  EyeOff,
  PenLine,
  Plus,
  Trash2,
  X,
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
import {
  buildGlossaryRows,
  extractProblemSpecialChars,
} from '../utils/morpheme';

export type PanelTab = 'glossary' | 'rules' | 'tasks';

export type ActiveInsertTarget =
  | { kind: 'task'; taskId: string; label: string }
  | { kind: 'rule' }
  | { kind: 'scratchpad' };

interface RightPanelProps {
  problem: Problem;
  state: ProblemWorkspaceState;
  grabbedSnippets: string[];
  onClearGrabbed: () => void;
  onRegisterInsertHandler: (
    fn: ((text: string) => { label: string } | null) | null
  ) => void;
  onRegisterQuickChips: (chips: string[]) => void;
  onCollapse?: () => void;
  onUpdateState: (
    updater: (prev: ProblemWorkspaceState) => ProblemWorkspaceState
  ) => void;
}

export function RightPanel({
  problem,
  state,
  grabbedSnippets,
  onClearGrabbed,
  onRegisterInsertHandler,
  onRegisterQuickChips,
  onCollapse,
  onUpdateState,
}: RightPanelProps) {
  const [activeTab, setActiveTab] = useState<PanelTab>('glossary');
  const [ruleFormula, setRuleFormula] = useState('');
  const [ruleExplanation, setRuleExplanation] = useState('');
  const [manualMorpheme, setManualMorpheme] = useState('');
  const [manualCategory, setManualCategory] = useState<MorphemeCategory>('root');
  const [manualGloss, setManualGloss] = useState('');
  const [revealedTasks, setRevealedTasks] = useState<Record<string, boolean>>({});
  const [revealAll, setRevealAll] = useState(false);

  const [quickInsertOpen, setQuickInsertOpen] = useState(true);
  const [manualAddOpen, setManualAddOpen] = useState(true);
  const [dropTargetTaskId, setDropTargetTaskId] = useState<string | null>(null);

  const formulaInputRef = useRef<HTMLInputElement | null>(null);
  const scratchpadRef = useRef<HTMLTextAreaElement | null>(null);
  const taskRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});

  const [activeTarget, setActiveTarget] = useState<ActiveInsertTarget | null>(
    () =>
      problem.tasks[0]
        ? { kind: 'task', taskId: problem.tasks[0].id, label: problem.tasks[0].label }
        : { kind: 'scratchpad' }
  );

  // Reset default target when switching problems
  useEffect(() => {
    setActiveTarget(
      problem.tasks[0]
        ? { kind: 'task', taskId: problem.tasks[0].id, label: problem.tasks[0].label }
        : { kind: 'scratchpad' }
    );
    setRevealedTasks({});
    setRevealAll(false);
  }, [problem.id]);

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

  const specialChars = useMemo(
    () => extractProblemSpecialChars(problem, state.rosettaEntriesOverride, 24),
    [problem, state.rosettaEntriesOverride]
  );

  // Keep ordered list of quick chips for Alt+1..9 shortcut
  useEffect(() => {
    const merged: string[] = [];
    const seen = new Set<string>();
    for (const s of grabbedSnippets) {
      if (!seen.has(s)) {
        seen.add(s);
        merged.push(s);
      }
    }
    for (const row of glossaryRows) {
      if (!seen.has(row.morpheme)) {
        seen.add(row.morpheme);
        merged.push(row.morpheme);
      }
    }
    onRegisterQuickChips(merged.slice(0, 9));
  }, [grabbedSnippets, glossaryRows, onRegisterQuickChips]);

  const insertIntoTarget = (
    text: string,
    overrideTarget?: ActiveInsertTarget
  ): { label: string } | null => {
    const target =
      overrideTarget ||
      activeTarget ||
      (problem.tasks[0]
        ? { kind: 'task', taskId: problem.tasks[0].id, label: problem.tasks[0].label }
        : { kind: 'scratchpad' });

    if (target.kind === 'rule') {
      setActiveTab('rules');
      const el = formulaInputRef.current;
      const start = el?.selectionStart ?? ruleFormula.length;
      const end = el?.selectionEnd ?? ruleFormula.length;
      const next = ruleFormula.slice(0, start) + text + ruleFormula.slice(end);
      setRuleFormula(next);
      requestAnimationFrame(() => {
        if (formulaInputRef.current) {
          formulaInputRef.current.focus();
          formulaInputRef.current.setSelectionRange(
            start + text.length,
            start + text.length
          );
        }
      });
      return { label: 'Rule' };
    }

    if (target.kind === 'scratchpad') {
      setActiveTab('rules');
      const el = scratchpadRef.current;
      const start = el?.selectionStart ?? state.scratchpad.length;
      const end = el?.selectionEnd ?? state.scratchpad.length;
      onUpdateState((prev) => {
        const cur = prev.scratchpad;
        const s = Math.min(start, cur.length);
        const e = Math.min(end, cur.length);
        return { ...prev, scratchpad: cur.slice(0, s) + text + cur.slice(e) };
      });
      requestAnimationFrame(() => {
        if (scratchpadRef.current) {
          scratchpadRef.current.focus();
          scratchpadRef.current.setSelectionRange(
            start + text.length,
            start + text.length
          );
        }
      });
      return { label: 'Scratchpad' };
    }

    // Default: Task answer box
    setActiveTab('tasks');
    setActiveTarget(target);
    const el = taskRefs.current[target.taskId];
    const currentText = state.taskAnswers[target.taskId] || '';
    const start = el?.selectionStart ?? currentText.length;
    const end = el?.selectionEnd ?? currentText.length;

    onUpdateState((prev) => {
      const cur = prev.taskAnswers[target.taskId] || '';
      const s = Math.min(start, cur.length);
      const e = Math.min(end, cur.length);
      return {
        ...prev,
        taskAnswers: {
          ...prev.taskAnswers,
          [target.taskId]: cur.slice(0, s) + text + cur.slice(e),
        },
      };
    });

    requestAnimationFrame(() => {
      const nextEl = taskRefs.current[target.taskId];
      if (nextEl) {
        nextEl.focus();
        const pos = Math.min(start + text.length, nextEl.value.length);
        nextEl.setSelectionRange(pos, pos);
      }
    });

    return { label: `Task ${target.label}` };
  };

  // Register live insert callback with App for Alt+G, Alt+V, Alt+Click, Alt+1..9
  const insertRef = useRef(insertIntoTarget);
  insertRef.current = insertIntoTarget;

  useEffect(() => {
    onRegisterInsertHandler((text: string) => insertRef.current(text));
    return () => onRegisterInsertHandler(null);
  }, [onRegisterInsertHandler]);

  const handleInsertIpa = (symbol: string) => {
    if (activeTarget?.kind === 'scratchpad') {
      insertIntoTarget(symbol, { kind: 'scratchpad' });
    } else {
      insertIntoTarget(symbol, { kind: 'rule' });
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

  const handleTaskDrop = (
    e: DragEvent<HTMLTextAreaElement>,
    taskId: string,
    label: string
  ) => {
    e.preventDefault();
    setDropTargetTaskId(null);
    const dropped = e.dataTransfer.getData('text/plain');
    if (!dropped) return;
    insertIntoTarget(dropped, { kind: 'task', taskId, label });
  };

  const handleChipDragStart = (e: DragEvent<HTMLElement>, text: string) => {
    e.dataTransfer.setData('text/plain', text);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const answeredCount = problem.tasks.filter((t) =>
    (state.taskAnswers[t.id] || '').trim()
  ).length;

  const activeTargetLabel =
    activeTarget?.kind === 'task'
      ? `Task ${activeTarget.label}`
      : activeTarget?.kind === 'rule'
        ? 'Rule'
        : 'Scratchpad';

  return (
    <aside className="sidebar-right" aria-label="Live Analysis Panel">
      <div className="panel-tabs-bar">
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

        {onCollapse && (
          <button
            type="button"
            className="btn btn-icon btn-ghost panel-collapse-btn"
            onClick={onCollapse}
            title="Collapse right panel (Alt+])"
            aria-label="Collapse right panel"
          >
            <ChevronRight size={14} strokeWidth={1.5} />
          </button>
        )}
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
                Paint morphemes in the corpus to populate the glossary
                automatically, or add an entry below.
              </div>
            ) : (
              <table className="glossary-table" style={{ marginBottom: 14 }}>
                <thead>
                  <tr>
                    <th>Morpheme</th>
                    <th>Category</th>
                    <th>Gloss</th>
                    <th style={{ textAlign: 'right' }}>#</th>
                    <th style={{ width: 46 }} />
                  </tr>
                </thead>
                <tbody>
                  {glossaryRows.map((row) => {
                    const style = CATEGORY_BY_ID[row.category];
                    return (
                      <tr key={row.morpheme}>
                        <td
                          className="mono"
                          style={{
                            fontWeight: 600,
                            color: style.color,
                            cursor: 'grab',
                          }}
                          draggable
                          onDragStart={(e) =>
                            handleChipDragStart(e, row.morpheme)
                          }
                          title="Drag onto a task answer or click → to insert"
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
                          <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                            <button
                              type="button"
                              className="btn btn-icon btn-ghost"
                              style={{ width: 22, height: 22 }}
                              onClick={() => insertIntoTarget(row.morpheme)}
                              title={`Insert "${row.morpheme}" into ${activeTargetLabel}`}
                            >
                              <CornerDownLeft size={12} strokeWidth={1.5} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-icon btn-ghost"
                              style={{ width: 22, height: 22 }}
                              onClick={() =>
                                handleDeleteGlossaryRow(row.morpheme)
                              }
                              title="Remove morpheme tag"
                            >
                              <Trash2 size={12} strokeWidth={1.5} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {/* Collapsible Quick Add Morpheme */}
            <div className="collapsible-box">
              <button
                type="button"
                className="collapsible-box-header"
                onClick={() => setManualAddOpen((v) => !v)}
              >
                <span className="sidebar-heading" style={{ margin: 0 }}>
                  Add Morpheme Manually
                </span>
                {manualAddOpen ? (
                  <ChevronDown size={13} strokeWidth={1.5} />
                ) : (
                  <ChevronRight size={13} strokeWidth={1.5} />
                )}
              </button>

              {manualAddOpen && (
                <div className="collapsible-box-body">
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: 6,
                      marginBottom: 6,
                    }}
                  >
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
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB 2: RULES & SCRATCHPAD ==================== */}
        {activeTab === 'rules' && (
          <div>
            <div className="sidebar-heading">
              <span>IPA &amp; Formal Notation Bar</span>
              <span
                style={{
                  fontWeight: 400,
                  textTransform: 'none',
                  letterSpacing: 0,
                }}
              >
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
                onFocus={() => setActiveTarget({ kind: 'rule' })}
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
                      <div
                        className="mono"
                        style={{ fontSize: 13, fontWeight: 500 }}
                      >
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
              onFocus={() => setActiveTarget({ kind: 'scratchpad' })}
              onChange={(e) =>
                onUpdateState((prev) => ({
                  ...prev,
                  scratchpad: e.target.value,
                }))
              }
            />
          </div>
        )}

        {/* ==================== TAB 3: TASKS & CHECK ==================== */}
        {activeTab === 'tasks' && (
          <div>
            {/* Quick Grab & Insert Palette */}
            <div className="quick-insert-box">
              <button
                type="button"
                className="collapsible-box-header"
                onClick={() => setQuickInsertOpen((v) => !v)}
              >
                <span className="sidebar-heading" style={{ margin: 0, gap: 6 }}>
                  <span>Quick Insert</span>
                  <span className="tag" style={{ fontSize: 10 }}>
                    → {activeTargetLabel}
                  </span>
                </span>
                {quickInsertOpen ? (
                  <ChevronDown size={13} strokeWidth={1.5} />
                ) : (
                  <ChevronRight size={13} strokeWidth={1.5} />
                )}
              </button>

              {quickInsertOpen && (
                <div className="collapsible-box-body">
                  <div className="shortcut-hint mono">
                    <span><kbd>Alt+G</kbd> grab selection</span>
                    <span><kbd>Alt+V</kbd> paste last</span>
                    <span><kbd>Alt+1–9</kbd> insert chip</span>
                    <span><kbd>Alt+Click</kbd> word</span>
                  </div>

                  {/* Grabbed Snippets */}
                  {grabbedSnippets.length > 0 && (
                    <div className="quick-insert-group">
                      <div className="quick-insert-label">
                        <span>Grabbed</span>
                        <button
                          type="button"
                          className="quick-insert-clear"
                          onClick={onClearGrabbed}
                          title="Clear grabbed snippets"
                        >
                          <X size={11} strokeWidth={1.5} />
                          Clear
                        </button>
                      </div>
                      <div className="quick-chip-row">
                        {grabbedSnippets.map((snippet, idx) => (
                          <button
                            key={`g-${snippet}`}
                            type="button"
                            className="grab-chip mono"
                            draggable
                            onDragStart={(e) => handleChipDragStart(e, snippet)}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => insertIntoTarget(snippet)}
                            title={`Click or drag onto answer box${idx < 9 ? ` (Alt+${idx + 1})` : ''}`}
                          >
                            {idx < 9 && (
                              <span className="grab-chip-idx">{idx + 1}</span>
                            )}
                            <span>{snippet}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Glossary Morphemes */}
                  {glossaryRows.length > 0 && (
                    <div className="quick-insert-group">
                      <div className="quick-insert-label">
                        <span>Morphemes (click or drag)</span>
                      </div>
                      <div className="quick-chip-row">
                        {glossaryRows.map((row) => {
                          const style = CATEGORY_BY_ID[row.category];
                          return (
                            <button
                              key={`m-${row.morpheme}`}
                              type="button"
                              className="grab-chip mono"
                              style={{
                                background: style.tint,
                                borderColor: style.border,
                                color: style.color,
                              }}
                              draggable
                              onDragStart={(e) =>
                                handleChipDragStart(e, row.morpheme)
                              }
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => insertIntoTarget(row.morpheme)}
                              title={`Insert "${row.morpheme}"${row.gloss ? ` (${row.gloss})` : ''}`}
                            >
                              {row.morpheme}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Auto-Extracted Special Characters from Problem */}
                  {specialChars.length > 0 && (
                    <div className="quick-insert-group">
                      <div className="quick-insert-label">
                        <span>Characters in This Problem</span>
                      </div>
                      <div className="quick-chip-row">
                        {specialChars.map((ch) => (
                          <button
                            key={`c-${ch}`}
                            type="button"
                            className="ipa-btn"
                            style={{ minWidth: 26, height: 24, padding: '0 5px', fontSize: 12.5 }}
                            draggable
                            onDragStart={(e) => handleChipDragStart(e, ch)}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => insertIntoTarget(ch)}
                            title={`Insert "${ch}"`}
                          >
                            {ch}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {grabbedSnippets.length === 0 &&
                    glossaryRows.length === 0 &&
                    specialChars.length === 0 && (
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                        Select any word in the corpus and press{' '}
                        <code className="mono">Alt+G</code>, or drag a morpheme
                        directly into an answer box below.
                      </div>
                    )}
                </div>
              )}
            </div>

            <div className="sidebar-heading">
              <span>Problem Tasks</span>
              {problem.solution && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  style={{
                    height: 22,
                    fontSize: 11,
                    textTransform: 'none',
                    letterSpacing: 0,
                  }}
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
                const isTarget =
                  activeTarget?.kind === 'task' &&
                  activeTarget.taskId === task.id;
                const isDropping = dropTargetTaskId === task.id;

                return (
                  <div key={task.id} className="task-item-card">
                    <div className="task-prompt">
                      <span className="tag" style={{ marginRight: 6 }}>
                        {task.label}
                      </span>
                      {task.prompt}
                    </div>
                    <textarea
                      ref={(el) => {
                        taskRefs.current[task.id] = el;
                      }}
                      className={`field-textarea mono task-textarea ${
                        isTarget ? 'is-active-target' : ''
                      } ${isDropping ? 'is-drop-target' : ''}`}
                      rows={2}
                      style={{ fontSize: 12.5, resize: 'vertical' }}
                      placeholder="Type or drop morphemes / words here..."
                      value={userAnswer}
                      onFocus={() =>
                        setActiveTarget({
                          kind: 'task',
                          taskId: task.id,
                          label: task.label,
                        })
                      }
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'copy';
                        if (dropTargetTaskId !== task.id) {
                          setDropTargetTaskId(task.id);
                        }
                      }}
                      onDragLeave={() => {
                        if (dropTargetTaskId === task.id) {
                          setDropTargetTaskId(null);
                        }
                      }}
                      onDrop={(e) => handleTaskDrop(e, task.id, task.label)}
                      onChange={(e) =>
                        handleUpdateTaskAnswer(task.id, e.target.value)
                      }
                    />
                    {expected && (
                      <div style={{ marginTop: 6 }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          style={{
                            height: 24,
                            fontSize: 11.5,
                            padding: '0 6px',
                          }}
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
                <div
                  className="mono"
                  style={{
                    fontSize: 12,
                    lineHeight: 1.55,
                    whiteSpace: 'pre-wrap',
                  }}
                >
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
