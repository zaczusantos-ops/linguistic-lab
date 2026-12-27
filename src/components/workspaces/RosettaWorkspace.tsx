import { useMemo, useState } from 'react';
import {
  AlignLeft,
  ArrowDownAZ,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpAZ,
  Check,
  Copy,
  CornerDownLeft,
  Eraser,
  ListOrdered,
  Plus,
  RotateCcw,
  Scissors,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { RosettaEntry, RosettaProblem } from '../../types/problem';
import type {
  MorphemeCategory,
  MorphemeTagRecord,
  ProblemWorkspaceState,
} from '../../types/workspace';
import { CATEGORY_BY_ID, MORPHEME_CATEGORIES } from '../../data/constants';
import {
  highlightPropagatedTags,
  reverseString,
  splitWordByCuts,
  toggleCutIndex,
} from '../../utils/morpheme';

type SortMode = 'original' | 'alpha' | 'reverse';

interface RosettaWorkspaceProps {
  problem: RosettaProblem;
  state: ProblemWorkspaceState;
  editMode: boolean;
  onSetEditMode: (next: boolean) => void;
  onGrabText?: (text: string, opts?: { insert?: boolean; copy?: boolean }) => void;
  onUpdateState: (
    updater: (prev: ProblemWorkspaceState) => ProblemWorkspaceState
  ) => void;
}

function clearCutsForEntries(
  cuts: Record<string, number[]>,
  entryIds: string[]
): Record<string, number[]> {
  if (entryIds.length === 0) return cuts;
  const prefixes = entryIds.map((id) => `${id}:`);
  const next: Record<string, number[]> = {};
  for (const [k, v] of Object.entries(cuts)) {
    if (!prefixes.some((p) => k.startsWith(p))) {
      next[k] = v;
    }
  }
  return next;
}

function entriesToBulkText(entries: RosettaEntry[]): string {
  return entries
    .map((e) =>
      e.note ? `${e.source} | ${e.target} | ${e.note}` : `${e.source} | ${e.target}`
    )
    .join('\n');
}

function parseBulkTextToEntries(text: string): RosettaEntry[] {
  const lines = text.split(/\r?\n/);
  const result: RosettaEntry[] = [];
  lines.forEach((raw, idx) => {
    const line = raw.trim();
    if (!line) return;
    let parts: string[];
    if (line.includes('|')) {
      parts = line.split('|').map((s) => s.trim());
    } else if (line.includes('\t')) {
      parts = line.split('\t').map((s) => s.trim());
    } else {
      parts = [line, ''];
    }
    const entry: RosettaEntry = {
      id: `ed-${Date.now()}-${idx}`,
      source: parts[0] || '',
      target: parts[1] || '',
    };
    if (parts[2]) entry.note = parts[2];
    result.push(entry);
  });
  return result;
}

export function RosettaWorkspace({
  problem,
  state,
  editMode,
  onSetEditMode,
  onGrabText,
  onUpdateState,
}: RosettaWorkspaceProps) {
  const [sortMode, setSortMode] = useState<SortMode>('original');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<MorphemeCategory | 'all'>(
    'all'
  );
  const [selectedMorpheme, setSelectedMorpheme] = useState<string | null>(null);
  const [customLabelInput, setCustomLabelInput] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');

  const effectiveEntries = state.rosettaEntriesOverride ?? problem.corpus.entries;
  const hasOverrides = Boolean(state.rosettaEntriesOverride);

  const commitEntries = (
    nextEntries: RosettaEntry[],
    invalidateCutIds: string[] = []
  ) => {
    onUpdateState((prev) => ({
      ...prev,
      rosettaEntriesOverride: nextEntries,
      cuts: clearCutsForEntries(prev.cuts, invalidateCutIds),
    }));
  };

  const handleUpdateEntryField = (
    entryId: string,
    field: 'source' | 'target' | 'note',
    value: string
  ) => {
    const next = effectiveEntries.map((entry) => {
      if (entry.id !== entryId) return entry;
      if (field === 'note') {
        return { ...entry, note: value || undefined };
      }
      return { ...entry, [field]: value };
    });
    commitEntries(next, field === 'source' ? [entryId] : []);
  };

  const handleSwapEntry = (entryId: string) => {
    const next = effectiveEntries.map((entry) =>
      entry.id === entryId
        ? { ...entry, source: entry.target, target: entry.source }
        : entry
    );
    commitEntries(next, [entryId]);
  };

  const handleSwapAll = () => {
    const next = effectiveEntries.map((entry) => ({
      ...entry,
      source: entry.target,
      target: entry.source,
    }));
    commitEntries(
      next,
      effectiveEntries.map((e) => e.id)
    );
  };

  const handleMergeDown = (entryIdx: number) => {
    if (entryIdx < 0 || entryIdx >= effectiveEntries.length - 1) return;
    const cur = effectiveEntries[entryIdx];
    const nxt = effectiveEntries[entryIdx + 1];
    const mergedSource = [cur.source.trim(), nxt.source.trim()]
      .filter(Boolean)
      .join(' ');
    const mergedTarget = [cur.target.trim(), nxt.target.trim()]
      .filter(Boolean)
      .join(' ');
    const mergedNote = [cur.note?.trim(), nxt.note?.trim()]
      .filter(Boolean)
      .join(' · ');
    const merged: RosettaEntry = {
      ...cur,
      source: mergedSource,
      target: mergedTarget,
      ...(mergedNote ? { note: mergedNote } : { note: undefined }),
    };
    const next = [
      ...effectiveEntries.slice(0, entryIdx),
      merged,
      ...effectiveEntries.slice(entryIdx + 2),
    ];
    commitEntries(next, [cur.id, nxt.id]);
  };

  const handleDeleteEntry = (entryId: string) => {
    const next = effectiveEntries.filter((e) => e.id !== entryId);
    commitEntries(next, [entryId]);
  };

  const handleAddRow = () => {
    const next: RosettaEntry[] = [
      ...effectiveEntries,
      {
        id: `ed-${Date.now()}-${effectiveEntries.length}`,
        source: '',
        target: '',
      },
    ];
    commitEntries(next);
  };

  const handleOpenBulk = () => {
    if (!bulkOpen) {
      setBulkText(entriesToBulkText(effectiveEntries));
    }
    setBulkOpen((v) => !v);
  };

  const handleApplyBulk = () => {
    const parsed = parseBulkTextToEntries(bulkText);
    commitEntries(
      parsed,
      effectiveEntries.map((e) => e.id)
    );
    setBulkOpen(false);
  };

  const handleResetOriginal = () => {
    onUpdateState((prev) => {
      const next: ProblemWorkspaceState = {
        ...prev,
        cuts: clearCutsForEntries(
          prev.cuts,
          (prev.rosettaEntriesOverride ?? []).map((e) => e.id)
        ),
      };
      delete next.rosettaEntriesOverride;
      return next;
    });
    setBulkOpen(false);
  };

  const handleToggleCut = (wordKey: string, charIndex: number) => {
    onUpdateState((prev) => ({
      ...prev,
      cuts: {
        ...prev.cuts,
        [wordKey]: toggleCutIndex(prev.cuts[wordKey], charIndex),
      },
    }));
  };

  const handleApplyTag = (category: MorphemeCategory) => {
    if (!selectedMorpheme) return;
    const key = selectedMorpheme.toLowerCase();
    onUpdateState((prev) => {
      const existing = prev.morphemeTags[key];
      const nextRecord: MorphemeTagRecord = {
        category,
        gloss: existing?.gloss || '',
        customLabel:
          category === 'custom'
            ? customLabelInput.trim() || existing?.customLabel || 'Tag'
            : undefined,
      };
      return {
        ...prev,
        morphemeTags: {
          ...prev.morphemeTags,
          [key]: nextRecord,
        },
      };
    });
  };

  const handleUpdateSelectedGloss = (gloss: string) => {
    if (!selectedMorpheme) return;
    const key = selectedMorpheme.toLowerCase();
    onUpdateState((prev) => {
      const existing = prev.morphemeTags[key];
      if (!existing) return prev;
      return {
        ...prev,
        morphemeTags: {
          ...prev.morphemeTags,
          [key]: { ...existing, gloss },
        },
      };
    });
  };

  const handleRemoveTag = (morphemeKey: string) => {
    onUpdateState((prev) => {
      const next = { ...prev.morphemeTags };
      delete next[morphemeKey];
      return { ...prev, morphemeTags: next };
    });
  };

  const handleClearAllCuts = () => {
    onUpdateState((prev) => ({ ...prev, cuts: {} }));
  };

  const displayedEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const indexed = effectiveEntries.map((entry, idx) => ({
      entry,
      originalIndex: idx + 1,
      arrayIndex: idx,
    }));

    const filtered = indexed.filter(({ entry }) => {
      if (q) {
        const matchText =
          entry.source.toLowerCase().includes(q) ||
          entry.target.toLowerCase().includes(q);
        if (!matchText) return false;
      }
      if (!editMode && categoryFilter !== 'all') {
        const lowerSrc = entry.source.toLowerCase();
        const matchingKeys = Object.entries(state.morphemeTags)
          .filter(([, rec]) => rec.category === categoryFilter)
          .map(([k]) => k);
        if (!matchingKeys.some((k) => lowerSrc.includes(k))) {
          return false;
        }
      }
      return true;
    });

    if (editMode) {
      return filtered;
    }

    if (sortMode === 'alpha') {
      return [...filtered].sort((a, b) =>
        a.entry.source.localeCompare(b.entry.source)
      );
    }
    if (sortMode === 'reverse') {
      return [...filtered].sort((a, b) =>
        reverseString(a.entry.source).localeCompare(reverseString(b.entry.source))
      );
    }
    return filtered;
  }, [
    effectiveEntries,
    editMode,
    searchQuery,
    categoryFilter,
    sortMode,
    state.morphemeTags,
  ]);

  const selectedKey = selectedMorpheme?.toLowerCase() || null;
  const selectedTag = selectedKey ? state.morphemeTags[selectedKey] : undefined;
  const totalCuts = Object.values(state.cuts).reduce((acc, arr) => acc + arr.length, 0);

  return (
    <div>
      {/* Linguistic Sorting & Filtering Toolbar */}
      <div className="workbench-toolbar">
        <div className="toolbar-group">
          <span className="toolbar-label">Sort</span>
          <button
            type="button"
            className={`btn btn-sm ${editMode || sortMode === 'original' ? 'btn-active' : ''}`}
            disabled={editMode}
            onClick={() => setSortMode('original')}
            title="Restore original corpus order"
          >
            <ListOrdered size={14} strokeWidth={1.5} />
            Original
          </button>
          <button
            type="button"
            className={`btn btn-sm ${!editMode && sortMode === 'alpha' ? 'btn-active' : ''}`}
            disabled={editMode}
            onClick={() => setSortMode('alpha')}
            title={editMode ? 'Exit Edit Mode to sort corpus' : 'Sort alphabetically by target language'}
          >
            <ArrowDownAZ size={14} strokeWidth={1.5} />
            A–Z
          </button>
          <button
            type="button"
            className={`btn btn-sm ${!editMode && sortMode === 'reverse' ? 'btn-active' : ''}`}
            disabled={editMode}
            onClick={() => setSortMode('reverse')}
            title={editMode ? 'Exit Edit Mode to sort corpus' : 'Reverse alphabetical sort (by suffix / word ending)'}
          >
            <ArrowUpAZ size={14} strokeWidth={1.5} />
            Reverse (Suffix)
          </button>
        </div>

        <div className="toolbar-group">
          <div style={{ position: 'relative', width: 190 }}>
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
              style={{ paddingLeft: 26, height: 26, fontSize: 12 }}
              placeholder="Filter corpus..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          {hasOverrides && !editMode && (
            <span
              className="tag tag-terracotta"
              title="This corpus has local corrections saved in your browser"
            >
              Edited
            </span>
          )}
          {totalCuts > 0 && !editMode && (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={handleClearAllCuts}
              title="Remove all morpheme cuts in this problem"
            >
              <Eraser size={13} strokeWidth={1.5} />
              Clear cuts ({totalCuts})
            </button>
          )}
        </div>
      </div>

      {/* Edit Mode Action Bar */}
      {editMode && (
        <div className="rosetta-edit-bar">
          <div className="rosetta-edit-bar-top">
            <div className="toolbar-group">
              <span className="tag tag-terracotta">Edit Mode</span>
              <span style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                Fix broken PDF sentences inline. Changes auto-save locally.
              </span>
            </div>
            <div className="toolbar-group">
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleAddRow}
                title="Add a blank row to the corpus"
              >
                <Plus size={13} strokeWidth={1.5} />
                Add Row
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleSwapAll}
                title="Swap source and translation columns for every row"
              >
                <ArrowLeftRight size={13} strokeWidth={1.5} />
                Swap All
              </button>
              <button
                type="button"
                className={`btn btn-sm ${bulkOpen ? 'btn-active' : ''}`}
                onClick={handleOpenBulk}
                title="Edit or paste all lines at once (source | target | note)"
              >
                <AlignLeft size={13} strokeWidth={1.5} />
                Bulk Edit
              </button>
              {hasOverrides && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={handleResetOriginal}
                  title="Discard local edits and restore the original corpus"
                >
                  <RotateCcw size={13} strokeWidth={1.5} />
                  Reset to Original
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => {
                  setBulkOpen(false);
                  onSetEditMode(false);
                }}
              >
                <Check size={13} strokeWidth={1.5} />
                Done Editing
              </button>
            </div>
          </div>

          {bulkOpen && (
            <div className="rosetta-bulk-panel">
              <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginBottom: 6 }}>
                One entry per line using <code className="mono">source | target | note</code> (or Tab).
                Note is optional.
              </div>
              <textarea
                className="field-textarea mono"
                rows={10}
                style={{ fontSize: 12.5, lineHeight: 1.5 }}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder="ninakuona | I see you (sg.)"
              />
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: 8,
                  marginTop: 8,
                }}
              >
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setBulkOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={handleApplyBulk}
                >
                  <Check size={13} strokeWidth={1.5} />
                  Apply Bulk Changes
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Category Filter Strip & Usage Hint */}
      {!editMode && (
      <div className="palette-bar">
        <span className="toolbar-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <Scissors size={12} strokeWidth={1.5} />
          Filter Tag
        </span>
        <button
          type="button"
          className={`filter-pill ${categoryFilter === 'all' ? 'active' : ''}`}
          onClick={() => setCategoryFilter('all')}
        >
          All
        </button>
        {MORPHEME_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            className="category-chip"
            style={
              categoryFilter === cat.id
                ? {
                    borderColor: cat.color,
                    background: cat.tint,
                    color: cat.color,
                  }
                : undefined
            }
            onClick={() =>
              setCategoryFilter((prev) => (prev === cat.id ? 'all' : cat.id))
            }
          >
            <span
              className="category-chip-swatch"
              style={{ background: cat.color }}
            />
            {cat.label}
          </button>
        ))}
        <span
          style={{
            marginLeft: 'auto',
            fontSize: 11.5,
            color: 'var(--ink-secondary)',
          }}
        >
          Hover between letters to cut; click a morpheme to tag &amp; propagate.
        </span>
      </div>
      )}

      {/* Active Morpheme Tagging Bar */}
      {!editMode && selectedMorpheme && selectedKey && (
        <div className="selection-popover-bar">
          <div className="toolbar-group">
            <Tag size={14} strokeWidth={1.5} color="var(--accent-terracotta)" />
            <span className="mono" style={{ fontWeight: 600, fontSize: 14 }}>
              {selectedMorpheme}
            </span>
            <span style={{ color: 'var(--ink-muted)', fontSize: 12 }}>→</span>
            {MORPHEME_CATEGORIES.map((cat) => {
              const isCurrent = selectedTag?.category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  className="category-chip"
                  style={{
                    borderColor: isCurrent ? cat.color : 'var(--border-hairline)',
                    background: isCurrent ? cat.tint : 'var(--bg-paper)',
                    color: isCurrent ? cat.color : 'var(--ink-primary)',
                  }}
                  onClick={() => handleApplyTag(cat.id)}
                >
                  <span
                    className="category-chip-swatch"
                    style={{ background: cat.color }}
                  />
                  {cat.label}
                </button>
              );
            })}
            {selectedTag?.category === 'custom' && (
              <input
                type="text"
                className="field-input"
                style={{ width: 92, height: 26, fontSize: 12 }}
                placeholder="Label"
                value={customLabelInput || selectedTag.customLabel || ''}
                onChange={(e) => {
                  setCustomLabelInput(e.target.value);
                  onUpdateState((prev) => {
                    const cur = prev.morphemeTags[selectedKey];
                    if (!cur) return prev;
                    return {
                      ...prev,
                      morphemeTags: {
                        ...prev.morphemeTags,
                        [selectedKey]: { ...cur, customLabel: e.target.value },
                      },
                    };
                  });
                }}
              />
            )}
          </div>

          <div className="toolbar-group">
            {onGrabText && (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    onGrabText(selectedMorpheme, { insert: true, copy: true })
                  }
                  title="Insert into active answer box and copy (or Alt+Click)"
                >
                  <CornerDownLeft size={13} strokeWidth={1.5} />
                  Insert → Answer
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() =>
                    onGrabText(selectedMorpheme, { insert: false, copy: true })
                  }
                  title="Copy morpheme and pin to Grabbed tray"
                >
                  <Copy size={13} strokeWidth={1.5} />
                  Copy
                </button>
              </>
            )}
            {selectedTag && (
              <>
                <input
                  type="text"
                  className="field-input"
                  style={{ width: 150, height: 26, fontSize: 12 }}
                  placeholder="Gloss (e.g., 1SG, PAST)"
                  value={selectedTag.gloss}
                  onChange={(e) => handleUpdateSelectedGloss(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => handleRemoveTag(selectedKey)}
                >
                  Untag
                </button>
              </>
            )}
            <button
              type="button"
              className="btn btn-sm btn-icon btn-ghost"
              onClick={() => setSelectedMorpheme(null)}
              title="Close selection bar"
            >
              <X size={14} strokeWidth={1.5} />
            </button>
          </div>
        </div>
      )}

      {/* Main Corpus Table */}
      <table className="corpus-table">
        <thead>
          <tr>
            <th style={{ width: 46 }}>#</th>
            <th style={{ width: editMode ? '42%' : '52%' }}>
              {problem.corpus.sourceLabel}
            </th>
            <th>{problem.corpus.targetLabel}</th>
            {editMode && <th style={{ width: 112 }}>Actions</th>}
          </tr>
        </thead>
        <tbody>
          {displayedEntries.length === 0 ? (
            <tr>
              <td colSpan={editMode ? 4 : 3}>
                <div className="empty-state">
                  {editMode
                    ? 'No rows yet. Click "Add Row" above to insert a sentence.'
                    : 'No corpus items match the active filter.'}
                </div>
              </td>
            </tr>
          ) : editMode ? (
            displayedEntries.map(({ entry, originalIndex, arrayIndex }) => {
              const isLast = arrayIndex >= effectiveEntries.length - 1;
              const isFiltered = searchQuery.trim().length > 0;
              return (
                <tr key={entry.id} className="rosetta-edit-row">
                  <td className="corpus-index">{originalIndex}</td>
                  <td>
                    <input
                      type="text"
                      className="field-input mono"
                      style={{ fontSize: 13.5 }}
                      value={entry.source}
                      placeholder="Source phrase..."
                      onChange={(e) =>
                        handleUpdateEntryField(entry.id, 'source', e.target.value)
                      }
                    />
                  </td>
                  <td>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <input
                        type="text"
                        className="field-input serif"
                        style={{ fontSize: 14.5 }}
                        value={entry.target}
                        placeholder="Translation..."
                        onChange={(e) =>
                          handleUpdateEntryField(entry.id, 'target', e.target.value)
                        }
                      />
                      <input
                        type="text"
                        className="field-input"
                        style={{ fontSize: 11.5, padding: '3px 7px', color: 'var(--ink-secondary)' }}
                        value={entry.note || ''}
                        placeholder="Optional note..."
                        onChange={(e) =>
                          handleUpdateEntryField(entry.id, 'note', e.target.value)
                        }
                      />
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-icon btn-ghost"
                        onClick={() => handleSwapEntry(entry.id)}
                        title="Swap source and translation for this row"
                        aria-label="Swap row columns"
                      >
                        <ArrowLeftRight size={13} strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-icon btn-ghost"
                        disabled={isLast || isFiltered}
                        onClick={() => handleMergeDown(arrayIndex)}
                        title={
                          isFiltered
                            ? 'Clear filter to merge adjacent rows'
                            : isLast
                              ? 'Last row'
                              : 'Merge with the row below'
                        }
                        aria-label="Merge row with row below"
                      >
                        <ArrowDownToLine size={13} strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-icon btn-ghost"
                        onClick={() => handleDeleteEntry(entry.id)}
                        title="Delete this row"
                        aria-label="Delete row"
                      >
                        <Trash2 size={13} strokeWidth={1.5} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })
          ) : (
            displayedEntries.map(({ entry, originalIndex }) => {
              const words = entry.source.split(/\s+/).filter(Boolean);
              return (
                <tr key={entry.id}>
                  <td className="corpus-index">{originalIndex}</td>
                  <td>
                    {words.map((word, wordIdx) => {
                      const wordKey = `${entry.id}:${wordIdx}`;
                      const cuts = state.cuts[wordKey] || [];
                      const segments = splitWordByCuts(word, cuts);

                      return (
                        <span key={wordKey} className="slicer-word">
                          {segments.map((seg, segIdx) => {
                            const segKey = seg.text.toLowerCase();
                            const directTag = state.morphemeTags[segKey];
                            const directStyle = directTag
                              ? CATEGORY_BY_ID[directTag.category]
                              : null;
                            const propagatedSpans = !directTag
                              ? highlightPropagatedTags(seg.text, state.morphemeTags)
                              : null;
                            const isSelected = selectedKey === segKey;

                            return (
                              <span
                                key={`${wordKey}-${seg.start}`}
                                style={{ display: 'inline-flex', alignItems: 'center' }}
                              >
                                <span
                                  className={`slicer-segment ${isSelected ? 'selected' : ''}`}
                                  style={
                                    directStyle
                                      ? {
                                          backgroundColor: directStyle.tint,
                                          borderColor: directStyle.border,
                                          color: directStyle.color,
                                          fontWeight: 500,
                                        }
                                      : undefined
                                  }
                                  draggable
                                  onDragStart={(e) => {
                                    e.dataTransfer.setData('text/plain', seg.text);
                                    e.dataTransfer.effectAllowed = 'copy';
                                  }}
                                  onClick={(e) => {
                                    if (e.altKey && onGrabText) {
                                      e.preventDefault();
                                      onGrabText(seg.text, {
                                        insert: true,
                                        copy: true,
                                      });
                                      return;
                                    }
                                    setSelectedMorpheme(seg.text);
                                    setCustomLabelInput(
                                      state.morphemeTags[segKey]?.customLabel || ''
                                    );
                                  }}
                                  title={
                                    directTag
                                      ? `${CATEGORY_BY_ID[directTag.category].label}${directTag.gloss ? `: ${directTag.gloss}` : ''} · Alt+Click or drag to insert`
                                      : 'Click to tag · Alt+Click or drag onto answer box to insert'
                                  }
                                >
                                  {directTag
                                    ? Array.from(seg.text).map((ch, cIdx) => {
                                        const absIdx = seg.start + cIdx;
                                        return (
                                          <span key={absIdx} className="slicer-char-wrap">
                                            <span className="slicer-char">{ch}</span>
                                            {cIdx < Array.from(seg.text).length - 1 && (
                                              <span
                                                className="slicer-gap"
                                                title="Insert morpheme boundary"
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  handleToggleCut(wordKey, absIdx + 1);
                                                }}
                                              />
                                            )}
                                          </span>
                                        );
                                      })
                                    : (() => {
                                        // Render character-by-character while preserving propagated tag tint
                                        const charTagMap: Array<MorphemeTagRecord | undefined> =
                                          new Array(Array.from(seg.text).length).fill(undefined);
                                        if (propagatedSpans) {
                                          let charCursor = 0;
                                          for (const sp of propagatedSpans) {
                                            const len = Array.from(sp.text).length;
                                            for (let k = 0; k < len; k++) {
                                              charTagMap[charCursor + k] = sp.tag;
                                            }
                                            charCursor += len;
                                          }
                                        }
                                        const segChars = Array.from(seg.text);
                                        return segChars.map((ch, cIdx) => {
                                          const absIdx = seg.start + cIdx;
                                          const pTag = charTagMap[cIdx];
                                          const pStyle = pTag
                                            ? CATEGORY_BY_ID[pTag.category]
                                            : null;
                                          return (
                                            <span key={absIdx} className="slicer-char-wrap">
                                              <span
                                                className="slicer-char propagated-span"
                                                style={
                                                  pStyle
                                                    ? {
                                                        backgroundColor: pStyle.tint,
                                                        color: pStyle.color,
                                                        borderBottom: `1.5px solid ${pStyle.border}`,
                                                      }
                                                    : undefined
                                                }
                                              >
                                                {ch}
                                              </span>
                                              {cIdx < segChars.length - 1 && (
                                                <span
                                                  className="slicer-gap"
                                                  title="Insert morpheme boundary"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleToggleCut(wordKey, absIdx + 1);
                                                  }}
                                                />
                                              )}
                                            </span>
                                          );
                                        });
                                      })()}
                                </span>

                                {segIdx < segments.length - 1 && (
                                  <button
                                    type="button"
                                    className="slicer-cut-hyphen"
                                    title="Click to remove morpheme boundary"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleToggleCut(wordKey, seg.end);
                                    }}
                                  >
                                    -
                                  </button>
                                )}
                              </span>
                            );
                          })}
                        </span>
                      );
                    })}
                  </td>
                  <td style={{ fontFamily: 'var(--font-serif)', fontSize: 15 }}>
                    {entry.target}
                    {entry.note && (
                      <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                        {entry.note}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
