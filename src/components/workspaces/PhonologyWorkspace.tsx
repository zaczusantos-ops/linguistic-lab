import { useMemo, useState } from 'react';
import {
  ArrowDownAZ,
  ArrowUpAZ,
  GitCompare,
  ListOrdered,
  Scissors,
  Search,
} from 'lucide-react';
import type { PhonologyProblem } from '../../types/problem';
import type { ProblemWorkspaceState } from '../../types/workspace';
import { CATEGORY_BY_ID } from '../../data/constants';
import { diffPhonologyPair } from '../../utils/diff';
import { reverseString, splitWordByCuts, toggleCutIndex } from '../../utils/morpheme';

type PhonoSort = 'original' | 'alphaA' | 'reverseA' | 'reverseB';
type PhonoView = 'diff' | 'slice';

interface PhonologyWorkspaceProps {
  problem: PhonologyProblem;
  state: ProblemWorkspaceState;
  onGrabText?: (text: string, opts?: { insert?: boolean; copy?: boolean }) => void;
  onUpdateState: (
    updater: (prev: ProblemWorkspaceState) => ProblemWorkspaceState
  ) => void;
}

export function PhonologyWorkspace({
  problem,
  state,
  onGrabText,
  onUpdateState,
}: PhonologyWorkspaceProps) {
  const [sortMode, setSortMode] = useState<PhonoSort>('original');
  const [viewMode, setViewMode] = useState<PhonoView>('diff');
  const [searchQuery, setSearchQuery] = useState('');

  const displayedEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const indexed = problem.corpus.entries.map((entry, idx) => ({
      entry,
      originalIndex: idx + 1,
    }));

    const filtered = q
      ? indexed.filter(
          ({ entry }) =>
            entry.formA.toLowerCase().includes(q) ||
            entry.formB.toLowerCase().includes(q) ||
            (entry.gloss || '').toLowerCase().includes(q)
        )
      : indexed;

    if (sortMode === 'alphaA') {
      return [...filtered].sort((a, b) =>
        a.entry.formA.localeCompare(b.entry.formA)
      );
    }
    if (sortMode === 'reverseA') {
      return [...filtered].sort((a, b) =>
        reverseString(a.entry.formA).localeCompare(reverseString(b.entry.formA))
      );
    }
    if (sortMode === 'reverseB') {
      return [...filtered].sort((a, b) =>
        reverseString(a.entry.formB).localeCompare(reverseString(b.entry.formB))
      );
    }
    return filtered;
  }, [problem.corpus.entries, searchQuery, sortMode]);

  const handleToggleCut = (wordKey: string, charIdx: number) => {
    onUpdateState((prev) => ({
      ...prev,
      cuts: {
        ...prev.cuts,
        [wordKey]: toggleCutIndex(prev.cuts[wordKey], charIdx),
      },
    }));
  };

  const handleRowNote = (entryId: string, note: string) => {
    onUpdateState((prev) => ({
      ...prev,
      phonologyRowNotes: {
        ...prev.phonologyRowNotes,
        [entryId]: note,
      },
    }));
  };

  const renderSliceWord = (wordKey: string, word: string) => {
    const cuts = state.cuts[wordKey] || [];
    const segments = splitWordByCuts(word, cuts);
    return (
      <span className="slicer-word" style={{ marginRight: 0 }}>
        {segments.map((seg, segIdx) => {
          const tag = state.morphemeTags[seg.text.toLowerCase()];
          const style = tag ? CATEGORY_BY_ID[tag.category] : null;
          const chars = Array.from(seg.text);
          return (
            <span
              key={`${wordKey}-${seg.start}`}
              style={{ display: 'inline-flex', alignItems: 'center' }}
            >
              <span
                className="slicer-segment"
                style={
                  style
                    ? {
                        background: style.tint,
                        borderColor: style.border,
                        color: style.color,
                      }
                    : undefined
                }
              >
                {chars.map((ch, cIdx) => {
                  const absIdx = seg.start + cIdx;
                  return (
                    <span key={absIdx} className="slicer-char-wrap">
                      <span className="slicer-char">{ch}</span>
                      {cIdx < chars.length - 1 && (
                        <span
                          className="slicer-gap"
                          onClick={() => handleToggleCut(wordKey, absIdx + 1)}
                        />
                      )}
                    </span>
                  );
                })}
              </span>
              {segIdx < segments.length - 1 && (
                <button
                  type="button"
                  className="slicer-cut-hyphen"
                  onClick={() => handleToggleCut(wordKey, seg.end)}
                >
                  -
                </button>
              )}
            </span>
          );
        })}
      </span>
    );
  };

  return (
    <div>
      {/* Toolbar */}
      <div className="workbench-toolbar">
        <div className="toolbar-group">
          <span className="toolbar-label">View</span>
          <button
            type="button"
            className={`btn btn-sm ${viewMode === 'diff' ? 'btn-active' : ''}`}
            onClick={() => setViewMode('diff')}
          >
            <GitCompare size={13} strokeWidth={1.5} />
            Character Diff
          </button>
          <button
            type="button"
            className={`btn btn-sm ${viewMode === 'slice' ? 'btn-active' : ''}`}
            onClick={() => setViewMode('slice')}
          >
            <Scissors size={13} strokeWidth={1.5} />
            Morpheme Slicer
          </button>
        </div>

        <div className="toolbar-group">
          <span className="toolbar-label">Sort</span>
          <button
            type="button"
            className={`btn btn-sm ${sortMode === 'original' ? 'btn-active' : ''}`}
            onClick={() => setSortMode('original')}
          >
            <ListOrdered size={13} strokeWidth={1.5} />
            Original
          </button>
          <button
            type="button"
            className={`btn btn-sm ${sortMode === 'alphaA' ? 'btn-active' : ''}`}
            onClick={() => setSortMode('alphaA')}
          >
            <ArrowDownAZ size={13} strokeWidth={1.5} />
            Form A
          </button>
          <button
            type="button"
            className={`btn btn-sm ${sortMode === 'reverseA' ? 'btn-active' : ''}`}
            onClick={() => setSortMode('reverseA')}
            title="Sort by ending of Form A (coda grouping)"
          >
            <ArrowUpAZ size={13} strokeWidth={1.5} />
            Reverse A
          </button>
          <button
            type="button"
            className={`btn btn-sm ${sortMode === 'reverseB' ? 'btn-active' : ''}`}
            onClick={() => setSortMode('reverseB')}
            title="Sort by ending of Form B (suffix harmony grouping)"
          >
            <ArrowUpAZ size={13} strokeWidth={1.5} />
            Reverse B
          </button>
        </div>
      </div>

      {/* Legend & Filter */}
      <div className="palette-bar">
        <span className="toolbar-label">Diff Legend</span>
        <span className="mono" style={{ fontSize: 12 }}>
          <span className="diff-char changed">p → b</span> alternation
        </span>
        <span className="mono" style={{ fontSize: 12 }}>
          <span className="diff-char inserted">+ı</span> insertion / affix
        </span>
        <span className="mono" style={{ fontSize: 12 }}>
          <span className="diff-char deleted">−x</span> deletion
        </span>
        <div style={{ position: 'relative', width: 180, marginLeft: 'auto' }}>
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
            placeholder="Filter forms..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Comparison Table */}
      <table className="corpus-table">
        <thead>
          <tr>
            <th style={{ width: 42 }}>#</th>
            <th>{problem.corpus.formALabel}</th>
            <th>{problem.corpus.formBLabel}</th>
            <th>Delta</th>
            <th>Gloss</th>
            <th style={{ width: 185 }}>Environment / Note</th>
          </tr>
        </thead>
        <tbody>
          {displayedEntries.map(({ entry, originalIndex }) => {
            const diff = diffPhonologyPair(entry.formA, entry.formB);
            return (
              <tr key={entry.id}>
                <td className="corpus-index">{originalIndex}</td>
                <td
                  className="mono"
                  style={{ fontSize: 15, cursor: 'grab' }}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', entry.formA);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  onClick={(e) => {
                    if (e.altKey && onGrabText) {
                      e.preventDefault();
                      onGrabText(entry.formA, { insert: true, copy: true });
                    }
                  }}
                  title="Alt+Click or drag onto answer box to insert"
                >
                  {viewMode === 'diff'
                    ? diff.left.map((c, i) => (
                        <span key={i} className={`diff-char ${c.kind}`}>
                          {c.char}
                        </span>
                      ))
                    : renderSliceWord(`${entry.id}:A`, entry.formA)}
                </td>
                <td
                  className="mono"
                  style={{ fontSize: 15, cursor: 'grab' }}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', entry.formB);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  onClick={(e) => {
                    if (e.altKey && onGrabText) {
                      e.preventDefault();
                      onGrabText(entry.formB, { insert: true, copy: true });
                    }
                  }}
                  title="Alt+Click or drag onto answer box to insert"
                >
                  {viewMode === 'diff'
                    ? diff.right.map((c, i) => (
                        <span key={i} className={`diff-char ${c.kind}`}>
                          {c.char}
                        </span>
                      ))
                    : renderSliceWord(`${entry.id}:B`, entry.formB)}
                </td>
                <td>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {diff.summary.length > 0 ? (
                      diff.summary.map((s, idx) => (
                        <span key={idx} className="tag">
                          {s}
                        </span>
                      ))
                    ) : (
                      <span className="mono" style={{ color: 'var(--ink-muted)', fontSize: 12 }}>
                        —
                      </span>
                    )}
                  </div>
                </td>
                <td className="serif" style={{ fontSize: 14.5 }}>
                  {entry.gloss || '—'}
                </td>
                <td>
                  <input
                    type="text"
                    className="field-input mono"
                    style={{ height: 26, fontSize: 12, padding: '2px 7px' }}
                    placeholder="e.g. V_# / +back"
                    value={state.phonologyRowNotes[entry.id] || ''}
                    onChange={(e) => handleRowNote(entry.id, e.target.value)}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
