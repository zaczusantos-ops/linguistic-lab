import { useMemo, useState } from 'react';
import {
  ArrowDownAZ,
  ArrowUpAZ,
  Eraser,
  ListOrdered,
  Scissors,
  Search,
  Tag,
  X,
} from 'lucide-react';
import type { RosettaProblem } from '../../types/problem';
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
  onUpdateState: (
    updater: (prev: ProblemWorkspaceState) => ProblemWorkspaceState
  ) => void;
}

export function RosettaWorkspace({
  problem,
  state,
  onUpdateState,
}: RosettaWorkspaceProps) {
  const [sortMode, setSortMode] = useState<SortMode>('original');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<MorphemeCategory | 'all'>(
    'all'
  );
  const [selectedMorpheme, setSelectedMorpheme] = useState<string | null>(null);
  const [customLabelInput, setCustomLabelInput] = useState('');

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
    const indexed = problem.corpus.entries.map((entry, idx) => ({
      entry,
      originalIndex: idx + 1,
    }));

    const filtered = indexed.filter(({ entry }) => {
      if (q) {
        const matchText =
          entry.source.toLowerCase().includes(q) ||
          entry.target.toLowerCase().includes(q);
        if (!matchText) return false;
      }
      if (categoryFilter !== 'all') {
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
  }, [problem.corpus.entries, searchQuery, categoryFilter, sortMode, state.morphemeTags]);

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
            className={`btn btn-sm ${sortMode === 'original' ? 'btn-active' : ''}`}
            onClick={() => setSortMode('original')}
            title="Restore original corpus order"
          >
            <ListOrdered size={14} strokeWidth={1.5} />
            Original
          </button>
          <button
            type="button"
            className={`btn btn-sm ${sortMode === 'alpha' ? 'btn-active' : ''}`}
            onClick={() => setSortMode('alpha')}
            title="Sort alphabetically by target language"
          >
            <ArrowDownAZ size={14} strokeWidth={1.5} />
            A–Z
          </button>
          <button
            type="button"
            className={`btn btn-sm ${sortMode === 'reverse' ? 'btn-active' : ''}`}
            onClick={() => setSortMode('reverse')}
            title="Reverse alphabetical sort (by suffix / word ending)"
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
          {totalCuts > 0 && (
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

      {/* Category Filter Strip & Usage Hint */}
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

      {/* Active Morpheme Tagging Bar */}
      {selectedMorpheme && selectedKey && (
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
            <th style={{ width: '52%' }}>{problem.corpus.sourceLabel}</th>
            <th>{problem.corpus.targetLabel}</th>
          </tr>
        </thead>
        <tbody>
          {displayedEntries.length === 0 ? (
            <tr>
              <td colSpan={3}>
                <div className="empty-state">
                  No corpus items match the active filter.
                </div>
              </td>
            </tr>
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
                                  onClick={() => {
                                    setSelectedMorpheme(seg.text);
                                    setCustomLabelInput(
                                      state.morphemeTags[segKey]?.customLabel || ''
                                    );
                                  }}
                                  title={
                                    directTag
                                      ? `${CATEGORY_BY_ID[directTag.category].label}${directTag.gloss ? `: ${directTag.gloss}` : ''}`
                                      : 'Click to select & tag; click between letters to slice'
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
