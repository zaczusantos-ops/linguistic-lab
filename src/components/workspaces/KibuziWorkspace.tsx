import { useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  GripVertical,
  HelpCircle,
  Link2,
  Lock,
  Unlock,
  Unlink,
} from 'lucide-react';
import type { KibuziItem, KibuziProblem } from '../../types/problem';
import type {
  GroupColorKey,
  KibuziPair,
  ProblemWorkspaceState,
} from '../../types/workspace';
import { GROUP_COLOR_BY_KEY, GROUP_COLORS } from '../../data/constants';

interface KibuziWorkspaceProps {
  problem: KibuziProblem;
  state: ProblemWorkspaceState;
  onUpdateState: (
    updater: (prev: ProblemWorkspaceState) => ProblemWorkspaceState
  ) => void;
}

interface DraggableKibuziCardProps {
  item: KibuziItem;
  side: 'source' | 'target';
  indexLabel: string;
  colorKey?: GroupColorKey;
  isSelected: boolean;
  onSelect: () => void;
  onSetColor: (color?: GroupColorKey) => void;
}

function DraggableKibuziCard({
  item,
  side,
  indexLabel,
  colorKey,
  isSelected,
  onSelect,
  onSetColor,
}: DraggableKibuziCardProps) {
  const dragId = `${side}:${item.id}`;
  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    isDragging,
  } = useDraggable({
    id: dragId,
    data: { side, itemId: item.id },
  });
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: dragId,
    data: { side, itemId: item.id },
  });

  const colorStyle = colorKey ? GROUP_COLOR_BY_KEY[colorKey] : null;

  return (
    <div
      ref={(node) => {
        setDragRef(node);
        setDropRef(node);
      }}
      className={`kibuzi-card ${isDragging ? 'is-dragging' : ''} ${
        isOver ? 'is-over' : ''
      } ${isSelected ? 'is-selected' : ''}`}
      style={
        colorStyle
          ? {
              borderLeft: `3px solid ${colorStyle.hex}`,
              background: isOver ? 'var(--accent-terracotta-tint)' : colorStyle.tint,
            }
          : undefined
      }
      onClick={onSelect}
    >
      <div className="kibuzi-card-top">
        <span
          className="kibuzi-drag-handle"
          {...listeners}
          {...attributes}
          title="Drag onto a card in the opposite column to pair"
          onClick={(e) => e.stopPropagation()}
        >
          <GripVertical size={15} strokeWidth={1.5} />
        </span>
        <span className="tag" style={{ flexShrink: 0 }}>
          {indexLabel}
        </span>
        <div
          className={`kibuzi-card-text ${side === 'source' ? 'mono' : 'serif'}`}
          style={side === 'target' ? { fontSize: 14.5 } : undefined}
        >
          {item.text}
        </div>
      </div>

      <div className="kibuzi-card-actions" onClick={(e) => e.stopPropagation()}>
        <div className="color-dots" title="Group card by color">
          {GROUP_COLORS.map((c) => (
            <button
              key={c.key}
              type="button"
              className={`color-dot-btn ${colorKey === c.key ? 'active' : ''}`}
              style={{ background: c.hex }}
              title={`Group: ${c.label}`}
              onClick={() => onSetColor(colorKey === c.key ? undefined : c.key)}
            />
          ))}
        </div>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={onSelect}
          style={{ height: 22, fontSize: 11 }}
        >
          <Link2 size={12} strokeWidth={1.5} />
          {isSelected ? 'Selected' : 'Select to Pair'}
        </button>
      </div>
    </div>
  );
}

export function KibuziWorkspace({
  problem,
  state,
  onUpdateState,
}: KibuziWorkspaceProps) {
  const [activeDrag, setActiveDrag] = useState<{
    side: 'source' | 'target';
    item: KibuziItem;
  } | null>(null);
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [colorFilter, setColorFilter] = useState<GroupColorKey | 'all'>('all');
  const [showConfirmed, setShowConfirmed] = useState(true);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    })
  );

  const sourceMap = useMemo(
    () => new Map(problem.corpus.sourceItems.map((item, i) => [item.id, { item, idx: i + 1 }])),
    [problem.corpus.sourceItems]
  );
  const targetMap = useMemo(
    () =>
      new Map(
        problem.corpus.targetItems.map((item, i) => [
          item.id,
          { item, label: item.label || String.fromCharCode(65 + i) },
        ])
      ),
    [problem.corpus.targetItems]
  );

  const pairedSourceIds = useMemo(
    () => new Set(state.kibuziPairs.map((p) => p.sourceId)),
    [state.kibuziPairs]
  );
  const pairedTargetIds = useMemo(
    () => new Set(state.kibuziPairs.map((p) => p.targetId)),
    [state.kibuziPairs]
  );

  const unmatchedSources = useMemo(
    () =>
      problem.corpus.sourceItems.filter((item) => {
        if (pairedSourceIds.has(item.id)) return false;
        if (colorFilter !== 'all' && state.cardColors[item.id] !== colorFilter) {
          return false;
        }
        return true;
      }),
    [problem.corpus.sourceItems, pairedSourceIds, colorFilter, state.cardColors]
  );

  const unmatchedTargets = useMemo(
    () =>
      problem.corpus.targetItems.filter((item) => {
        if (pairedTargetIds.has(item.id)) return false;
        if (colorFilter !== 'all' && state.cardColors[item.id] !== colorFilter) {
          return false;
        }
        return true;
      }),
    [problem.corpus.targetItems, pairedTargetIds, colorFilter, state.cardColors]
  );

  const activePairs = state.kibuziPairs.filter((p) => !p.locked);
  const confirmedPairs = state.kibuziPairs.filter((p) => p.locked);

  const createPair = (sourceId: string, targetId: string) => {
    onUpdateState((prev) => {
      if (
        prev.kibuziPairs.some(
          (p) => p.sourceId === sourceId || p.targetId === targetId
        )
      ) {
        return prev;
      }
      const nextPair: KibuziPair = {
        id: `${sourceId}__${targetId}`,
        sourceId,
        targetId,
        locked: false,
        hypothesis: false,
      };
      return {
        ...prev,
        kibuziPairs: [...prev.kibuziPairs, nextPair],
      };
    });
    setSelectedSourceId(null);
    setSelectedTargetId(null);
  };

  const handleSelectCard = (side: 'source' | 'target', id: string) => {
    if (side === 'source') {
      if (selectedTargetId) {
        createPair(id, selectedTargetId);
      } else {
        setSelectedSourceId((prev) => (prev === id ? null : id));
      }
    } else {
      if (selectedSourceId) {
        createPair(selectedSourceId, id);
      } else {
        setSelectedTargetId((prev) => (prev === id ? null : id));
      }
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as
      | { side: 'source' | 'target'; itemId: string }
      | undefined;
    if (!data) return;
    const item =
      data.side === 'source'
        ? sourceMap.get(data.itemId)?.item
        : targetMap.get(data.itemId)?.item;
    if (item) setActiveDrag({ side: data.side, item });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDrag(null);
    const { active, over } = event;
    if (!over) return;
    const a = active.data.current as
      | { side: 'source' | 'target'; itemId: string }
      | undefined;
    const b = over.data.current as
      | { side: 'source' | 'target'; itemId: string }
      | undefined;
    if (!a || !b || a.side === b.side) return;
    const sourceId = a.side === 'source' ? a.itemId : b.itemId;
    const targetId = a.side === 'target' ? a.itemId : b.itemId;
    createPair(sourceId, targetId);
  };

  const handleSetCardColor = (itemId: string, color?: GroupColorKey) => {
    onUpdateState((prev) => {
      const next = { ...prev.cardColors };
      if (!color) delete next[itemId];
      else next[itemId] = color;
      return { ...prev, cardColors: next };
    });
  };

  const handleToggleLock = (pairId: string) => {
    onUpdateState((prev) => ({
      ...prev,
      kibuziPairs: prev.kibuziPairs.map((p) =>
        p.id === pairId
          ? { ...p, locked: !p.locked, hypothesis: !p.locked ? false : p.hypothesis }
          : p
      ),
    }));
  };

  const handleToggleHypothesis = (pairId: string) => {
    onUpdateState((prev) => ({
      ...prev,
      kibuziPairs: prev.kibuziPairs.map((p) =>
        p.id === pairId ? { ...p, hypothesis: !p.hypothesis, locked: false } : p
      ),
    }));
  };

  const handleUnpair = (pairId: string) => {
    onUpdateState((prev) => ({
      ...prev,
      kibuziPairs: prev.kibuziPairs.filter((p) => p.id !== pairId),
    }));
  };

  return (
    <div>
      {/* Grouping & Progress Toolbar */}
      <div className="workbench-toolbar">
        <div className="toolbar-group">
          <span className="toolbar-label">Color Group</span>
          <button
            type="button"
            className={`filter-pill ${colorFilter === 'all' ? 'active' : ''}`}
            onClick={() => setColorFilter('all')}
          >
            All
          </button>
          {GROUP_COLORS.map((c) => (
            <button
              key={c.key}
              type="button"
              className="category-chip"
              style={
                colorFilter === c.key
                  ? { borderColor: c.hex, background: c.tint, color: c.hex }
                  : undefined
              }
              onClick={() =>
                setColorFilter((prev) => (prev === c.key ? 'all' : c.key))
              }
            >
              <span
                className="category-chip-swatch"
                style={{ background: c.hex }}
              />
              {c.label}
            </button>
          ))}
        </div>
        <div className="toolbar-group mono" style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
          <span>
            Matched: {state.kibuziPairs.length}/{problem.corpus.sourceItems.length}
          </span>
          <span>·</span>
          <span>Confirmed: {confirmedPairs.length}</span>
        </div>
      </div>

      {/* Drag & Drop Board */}
      <DndContext
        sensors={sensors}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="kibuzi-board">
          <div className="kibuzi-column">
            <div className="kibuzi-column-header">
              <span>{problem.corpus.sourceLabel}</span>
              <span className="mono">{unmatchedSources.length} remaining</span>
            </div>
            <div className="kibuzi-card-list">
              {unmatchedSources.length === 0 ? (
                <div className="empty-state">
                  All source cards are matched or hidden by filter.
                </div>
              ) : (
                unmatchedSources.map((item) => {
                  const info = sourceMap.get(item.id);
                  return (
                    <DraggableKibuziCard
                      key={item.id}
                      item={item}
                      side="source"
                      indexLabel={String(info?.idx ?? '')}
                      colorKey={state.cardColors[item.id]}
                      isSelected={selectedSourceId === item.id}
                      onSelect={() => handleSelectCard('source', item.id)}
                      onSetColor={(c) => handleSetCardColor(item.id, c)}
                    />
                  );
                })
              )}
            </div>
          </div>

          <div className="kibuzi-column">
            <div className="kibuzi-column-header">
              <span>{problem.corpus.targetLabel}</span>
              <span className="mono">{unmatchedTargets.length} remaining</span>
            </div>
            <div className="kibuzi-card-list">
              {unmatchedTargets.length === 0 ? (
                <div className="empty-state">
                  All translation cards are matched or hidden by filter.
                </div>
              ) : (
                unmatchedTargets.map((item) => {
                  const info = targetMap.get(item.id);
                  return (
                    <DraggableKibuziCard
                      key={item.id}
                      item={item}
                      side="target"
                      indexLabel={info?.label || ''}
                      colorKey={state.cardColors[item.id]}
                      isSelected={selectedTargetId === item.id}
                      onSelect={() => handleSelectCard('target', item.id)}
                      onSetColor={(c) => handleSetCardColor(item.id, c)}
                    />
                  );
                })
              )}
            </div>
          </div>
        </div>

        <DragOverlay>
          {activeDrag ? (
            <div
              className="kibuzi-card"
              style={{
                borderColor: 'var(--accent-terracotta)',
                width: 340,
              }}
            >
              <div
                className={activeDrag.side === 'source' ? 'mono' : 'serif'}
                style={{ fontSize: 13.5 }}
              >
                {activeDrag.item.text}
              </div>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {/* Active Working Pairs (Draft & Hypothesis) */}
      {activePairs.length > 0 && (
        <div className="kibuzi-pairs-section">
          <div className="kibuzi-pairs-header">
            <span>Working Pairs ({activePairs.length})</span>
            <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>
              Lock confirmed pairs to clear the table, or mark uncertain ones as Hypothesis.
            </span>
          </div>
          {activePairs.map((pair) => {
            const src = sourceMap.get(pair.sourceId);
            const tgt = targetMap.get(pair.targetId);
            if (!src || !tgt) return null;
            return (
              <div
                key={pair.id}
                className={`kibuzi-pair-row ${pair.hypothesis ? 'hypothesis' : ''}`}
              >
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                  <span className="tag">{src.idx}</span>
                  <span className="mono" style={{ fontSize: 13.5 }}>
                    {src.item.text}
                  </span>
                </div>
                <ArrowRight size={14} strokeWidth={1.5} color="var(--ink-muted)" />
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                  <span className="tag">{tgt.label}</span>
                  <span className="serif" style={{ fontSize: 14.5 }}>
                    {tgt.item.text}
                  </span>
                </div>
                <div className="toolbar-group">
                  <button
                    type="button"
                    className={`btn btn-sm ${pair.hypothesis ? 'btn-active' : ''}`}
                    style={
                      pair.hypothesis
                        ? {
                            background: 'var(--tag-ochre)',
                            borderColor: 'var(--tag-ochre)',
                          }
                        : undefined
                    }
                    onClick={() => handleToggleHypothesis(pair.id)}
                    title="Mark pair as uncertain hypothesis"
                  >
                    <HelpCircle size={13} strokeWidth={1.5} />
                    Hypothesis
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => handleToggleLock(pair.id)}
                    title="Lock pair into Confirmed Pairs"
                  >
                    <Lock size={13} strokeWidth={1.5} />
                    Lock
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-icon btn-ghost"
                    onClick={() => handleUnpair(pair.id)}
                    title="Unpair cards"
                  >
                    <Unlink size={13} strokeWidth={1.5} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Collapsible Confirmed Pairs Section */}
      {confirmedPairs.length > 0 && (
        <div className="kibuzi-pairs-section">
          <div
            className="kibuzi-pairs-header"
            style={{ cursor: 'pointer' }}
            onClick={() => setShowConfirmed((v) => !v)}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {showConfirmed ? (
                <ChevronDown size={14} strokeWidth={1.5} />
              ) : (
                <ChevronRight size={14} strokeWidth={1.5} />
              )}
              Confirmed Pairs ({confirmedPairs.length})
            </span>
            <span className="tag" style={{ color: 'var(--tag-moss)', borderColor: '#ABC7B4', background: '#EBF3EE' }}>
              Locked
            </span>
          </div>
          {showConfirmed &&
            confirmedPairs.map((pair) => {
              const src = sourceMap.get(pair.sourceId);
              const tgt = targetMap.get(pair.targetId);
              if (!src || !tgt) return null;
              return (
                <div key={pair.id} className="kibuzi-pair-row locked">
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <span className="tag">{src.idx}</span>
                    <span className="mono" style={{ fontSize: 13.5 }}>
                      {src.item.text}
                    </span>
                  </div>
                  <ArrowRight size={14} strokeWidth={1.5} color="var(--tag-moss)" />
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <span className="tag">{tgt.label}</span>
                    <span className="serif" style={{ fontSize: 14.5 }}>
                      {tgt.item.text}
                    </span>
                  </div>
                  <div className="toolbar-group">
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => handleToggleLock(pair.id)}
                      title="Unlock pair back to working pairs"
                    >
                      <Unlock size={13} strokeWidth={1.5} />
                      Unlock
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-icon btn-ghost"
                      onClick={() => handleUnpair(pair.id)}
                      title="Unpair cards"
                    >
                      <Unlink size={13} strokeWidth={1.5} />
                    </button>
                  </div>
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
}
