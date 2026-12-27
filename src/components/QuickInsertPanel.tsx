import { useEffect, useRef, useState, type DragEvent, type PointerEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  GripHorizontal,
  Pin,
  X,
} from 'lucide-react';
import { CATEGORY_BY_ID } from '../data/constants';
import type { GlossaryRow } from '../utils/morpheme';

export interface QuickInsertContentProps {
  grabbedSnippets: string[];
  glossaryRows: GlossaryRow[];
  specialChars: string[];
  onInsert: (text: string) => void;
  onClearGrabbed: () => void;
}

function handleChipDragStart(e: DragEvent<HTMLElement>, text: string) {
  e.dataTransfer.setData('text/plain', text);
  e.dataTransfer.effectAllowed = 'copy';
}

export function QuickInsertContent({
  grabbedSnippets,
  glossaryRows,
  specialChars,
  onInsert,
  onClearGrabbed,
}: QuickInsertContentProps) {
  return (
    <>
      <div className="shortcut-hint mono">
        <span>
          <kbd>Alt+G</kbd> grab selection
        </span>
        <span>
          <kbd>Alt+V</kbd> paste last
        </span>
        <span>
          <kbd>Alt+1–9</kbd> insert chip
        </span>
        <span>
          <kbd>Alt+Click</kbd> word
        </span>
      </div>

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
                onClick={() => onInsert(snippet)}
                title={`Click or drag onto answer box${idx < 9 ? ` (Alt+${idx + 1})` : ''}`}
              >
                {idx < 9 && <span className="grab-chip-idx">{idx + 1}</span>}
                <span>{snippet}</span>
              </button>
            ))}
          </div>
        </div>
      )}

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
                  onDragStart={(e) => handleChipDragStart(e, row.morpheme)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onInsert(row.morpheme)}
                  title={`Insert "${row.morpheme}"${row.gloss ? ` (${row.gloss})` : ''}`}
                >
                  {row.morpheme}
                </button>
              );
            })}
          </div>
        </div>
      )}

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
                style={{
                  minWidth: 26,
                  height: 24,
                  padding: '0 5px',
                  fontSize: 12.5,
                }}
                draggable
                onDragStart={(e) => handleChipDragStart(e, ch)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onInsert(ch)}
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
            <code className="mono">Alt+G</code>, or drag a morpheme directly
            into an answer box.
          </div>
        )}
    </>
  );
}

const STORAGE_POS_KEY = 'linguistic-lab:ui:floating-qi-pos:v1';

interface Pos {
  x: number;
  y: number;
}

function getDefaultPos(): Pos {
  if (typeof window === 'undefined') return { x: 320, y: 80 };
  return {
    x: Math.max(16, window.innerWidth - 360 - 340),
    y: 72,
  };
}

function loadSavedPos(): Pos {
  try {
    const raw = localStorage.getItem(STORAGE_POS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Pos;
      if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
        return clampPos(parsed.x, parsed.y);
      }
    }
  } catch {
    // ignore
  }
  return clampPos(getDefaultPos().x, getDefaultPos().y);
}

function clampPos(x: number, y: number): Pos {
  if (typeof window === 'undefined') return { x, y };
  const maxX = Math.max(12, window.innerWidth - 320);
  const maxY = Math.max(52, window.innerHeight - 60);
  return {
    x: Math.min(Math.max(12, x), maxX),
    y: Math.min(Math.max(52, y), maxY),
  };
}

interface FloatingQuickInsertProps extends QuickInsertContentProps {
  targetLabel: string;
  onDock: () => void;
  onClose: () => void;
}

export function FloatingQuickInsert({
  targetLabel,
  grabbedSnippets,
  glossaryRows,
  specialChars,
  onInsert,
  onClearGrabbed,
  onDock,
  onClose,
}: FloatingQuickInsertProps) {
  const [pos, setPos] = useState<Pos>(() => loadSavedPos());
  const [collapsed, setCollapsed] = useState(false);
  const dragStateRef = useRef<{
    pointerId: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  // Keep inside viewport on window resize
  useEffect(() => {
    const onResize = () => {
      setPos((prev) => clampPos(prev.x, prev.y));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Persist position
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_POS_KEY, JSON.stringify(pos));
    } catch {
      // ignore
    }
  }, [pos]);

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    // Don't start dragging when clicking action buttons inside header
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      offsetX: e.clientX - pos.x,
      offsetY: e.clientY - pos.y,
    };
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const ds = dragStateRef.current;
    if (!ds || ds.pointerId !== e.pointerId) return;
    setPos(clampPos(e.clientX - ds.offsetX, e.clientY - ds.offsetY));
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const ds = dragStateRef.current;
    if (!ds || ds.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="floating-qi-panel"
      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
      role="dialog"
      aria-label="Floating Quick Insert Panel"
    >
      <div
        className="floating-qi-header"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        title="Drag to move floating panel"
      >
        <div className="floating-qi-title-group">
          <GripHorizontal size={14} strokeWidth={1.5} color="var(--ink-muted)" />
          <span className="sidebar-collapse-title">Quick Insert</span>
          <span className="tag" style={{ fontSize: 10 }}>
            → {targetLabel}
          </span>
        </div>

        <div className="floating-qi-actions">
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            style={{ width: 22, height: 22 }}
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? 'Expand Quick Insert' : 'Minimize Quick Insert'}
            aria-label={collapsed ? 'Expand floating panel' : 'Minimize floating panel'}
          >
            {collapsed ? (
              <ChevronDown size={13} strokeWidth={1.5} />
            ) : (
              <ChevronUp size={13} strokeWidth={1.5} />
            )}
          </button>
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            style={{ width: 22, height: 22 }}
            onClick={onDock}
            title="Dock Quick Insert back into Tasks tab"
            aria-label="Dock Quick Insert back into Tasks tab"
          >
            <Pin size={12} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            style={{ width: 22, height: 22 }}
            onClick={onClose}
            title="Close floating Quick Insert"
            aria-label="Close floating Quick Insert"
          >
            <X size={13} strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="floating-qi-body">
          <QuickInsertContent
            grabbedSnippets={grabbedSnippets}
            glossaryRows={glossaryRows}
            specialChars={specialChars}
            onInsert={onInsert}
            onClearGrabbed={onClearGrabbed}
          />
        </div>
      )}
    </div>
  );
}
