import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, PictureInPicture2 } from 'lucide-react';
import { Header } from './components/Header';
import { HomeView } from './components/HomeView';
import { LibrarySidebar } from './components/LibrarySidebar';
import { ProblemIntro } from './components/ProblemIntro';
import { RightPanel } from './components/RightPanel';
import { FloatingQuickInsert } from './components/QuickInsertPanel';
import { ImportModal } from './components/ImportModal';
import { RosettaWorkspace } from './components/workspaces/RosettaWorkspace';
import { KibuziWorkspace } from './components/workspaces/KibuziWorkspace';
import { NumeralsWorkspace } from './components/workspaces/NumeralsWorkspace';
import { PhonologyWorkspace } from './components/workspaces/PhonologyWorkspace';
import { useWorkspaceStore } from './hooks/useWorkspaceStore';
import {
  buildGlossaryRows,
  extractProblemSpecialChars,
} from './utils/morpheme';
import {
  downloadMarkdown,
  exportWorkspaceToMarkdown,
} from './utils/markdownExport';
import type { Problem } from './types/problem';

const STORAGE_LEFT_OPEN_KEY = 'linguistic-lab:ui:left-open:v1';
const STORAGE_RIGHT_OPEN_KEY = 'linguistic-lab:ui:right-open:v1';

function readBoolStorage(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export function App() {
  const {
    allCatalogEntries,
    activeProblemId,
    setActiveProblemId,
    activeProblem,
    activeState,
    updateActiveState,
    setProblemStatus,
    addCustomProblem,
    deleteCustomProblem,
    getStatusForProblem,
    loadingCatalog,
    loadingProblem,
    error,
  } = useWorkspaceStore();

  const [view, setView] = useState<'home' | 'workbench'>('home');
  const [leftOpen, setLeftOpen] = useState<boolean>(() => {
    const defaultOpen =
      typeof window !== 'undefined' ? window.innerWidth > 1100 : true;
    return readBoolStorage(STORAGE_LEFT_OPEN_KEY, defaultOpen);
  });
  const [rightOpen, setRightOpen] = useState<boolean>(() => {
    const defaultOpen =
      typeof window !== 'undefined' ? window.innerWidth > 960 : true;
    return readBoolStorage(STORAGE_RIGHT_OPEN_KEY, defaultOpen);
  });
  const [importOpen, setImportOpen] = useState(false);
  const [rosettaEditMode, setRosettaEditMode] = useState(false);

  // Grab & Insert state
  const [grabbedSnippets, setGrabbedSnippets] = useState<string[]>([]);
  const [quickChips, setQuickChips] = useState<string[]>([]);
  const [floatingQuickInsert, setFloatingQuickInsert] = useState(false);
  const [activeTargetLabel, setActiveTargetLabel] = useState('Task 1');
  const [grabToast, setGrabToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const insertHandlerRef = useRef<
    ((text: string) => { label: string } | null) | null
  >(null);

  const floatingGlossaryRows = useMemo(
    () =>
      activeProblem
        ? buildGlossaryRows(
            activeProblem,
            activeState.cuts,
            activeState.morphemeTags,
            activeState.rosettaEntriesOverride
          )
        : [],
    [
      activeProblem,
      activeState.cuts,
      activeState.morphemeTags,
      activeState.rosettaEntriesOverride,
    ]
  );

  const floatingSpecialChars = useMemo(
    () =>
      activeProblem
        ? extractProblemSpecialChars(
            activeProblem,
            activeState.rosettaEntriesOverride,
            24
          )
        : [],
    [activeProblem, activeState.rosettaEntriesOverride]
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LEFT_OPEN_KEY, String(leftOpen));
    } catch {
      // ignore
    }
  }, [leftOpen]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_RIGHT_OPEN_KEY, String(rightOpen));
    } catch {
      // ignore
    }
  }, [rightOpen]);

  const showToast = useCallback((msg: string) => {
    setGrabToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setGrabToast(null), 1900);
  }, []);

  const handleRegisterInsertHandler = useCallback(
    (fn: ((text: string) => { label: string } | null) | null) => {
      insertHandlerRef.current = fn;
    },
    []
  );

  const handleGrabText = useCallback(
    (
      rawText: string,
      options: { insert?: boolean; copy?: boolean } = {
        insert: true,
        copy: true,
      }
    ) => {
      const text = rawText.trim();
      if (!text) return;

      setGrabbedSnippets((prev) =>
        [text, ...prev.filter((item) => item !== text)].slice(0, 12)
      );

      if (options.copy && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).catch(() => {
          // ignore clipboard permission errors
        });
      }

      if (options.insert) {
        if (!rightOpen) setRightOpen(true);
        // Wait a frame if panel was closed so insertHandler mounts
        const runInsert = () => {
          const result = insertHandlerRef.current?.(text);
          const preview =
            text.length > 26 ? `${text.slice(0, 26)}…` : text;
          if (result) {
            showToast(`Inserted "${preview}" → ${result.label}`);
          } else {
            showToast(`Grabbed "${preview}" (Alt+V to paste)`);
          }
        };
        if (!rightOpen) {
          requestAnimationFrame(() => requestAnimationFrame(runInsert));
        } else {
          runInsert();
        }
      } else {
        const preview = text.length > 26 ? `${text.slice(0, 26)}…` : text;
        showToast(`Copied "${preview}" (Alt+V to paste)`);
      }
    },
    [rightOpen, showToast]
  );

  // Global workbench shortcuts: Alt+G (grab selection), Alt+V (paste last), Alt+1..9 (quick chips), Alt+[ / Alt+] (collapse panels)
  useEffect(() => {
    if (view !== 'workbench' || !activeProblem || importOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;

      if (e.code === 'BracketLeft') {
        e.preventDefault();
        setLeftOpen((v) => !v);
        return;
      }
      if (e.code === 'BracketRight') {
        e.preventDefault();
        setRightOpen((v) => !v);
        return;
      }

      const lower = e.key.toLowerCase();

      if (lower === 'q') {
        e.preventDefault();
        setFloatingQuickInsert((v) => !v);
        return;
      }

      if (lower === 'g') {
        const sel = window.getSelection()?.toString().trim() || '';
        if (sel) {
          e.preventDefault();
          handleGrabText(sel, { insert: true, copy: true });
        }
        return;
      }

      if (lower === 'v') {
        if (grabbedSnippets.length > 0) {
          e.preventDefault();
          handleGrabText(grabbedSnippets[0], { insert: true, copy: false });
        }
        return;
      }

      if (/^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        const chip = quickChips[idx];
        if (chip) {
          e.preventDefault();
          handleGrabText(chip, { insert: true, copy: false });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, activeProblem, importOpen, grabbedSnippets, quickChips, handleGrabText]);

  const lastProblemEntry = useMemo(
    () => allCatalogEntries.find((e) => e.id === activeProblemId) || null,
    [allCatalogEntries, activeProblemId]
  );

  const handleSelectProblem = (id: string) => {
    setActiveProblemId(id);
    setRosettaEditMode(false);
    setGrabbedSnippets([]);
    setView('workbench');
  };

  const handleImportProblem = (problem: Problem) => {
    addCustomProblem(problem);
    setRosettaEditMode(false);
    setGrabbedSnippets([]);
    setView('workbench');
  };

  const handleExportMarkdown = () => {
    if (!activeProblem) return;
    const md = exportWorkspaceToMarkdown(activeProblem, activeState);
    downloadMarkdown(`${activeProblem.id}-notes.md`, md);
  };

  return (
    <div className="app-shell">
      <Header
        view={view}
        activeProblem={activeProblem}
        status={activeState.status}
        leftOpen={leftOpen}
        rightOpen={rightOpen}
        rosettaEditMode={rosettaEditMode}
        onGoHome={() => {
          setRosettaEditMode(false);
          setView('home');
        }}
        onToggleLeft={() => setLeftOpen((v) => !v)}
        onToggleRight={() => setRightOpen((v) => !v)}
        onToggleRosettaEditMode={() => setRosettaEditMode((v) => !v)}
        onChangeStatus={setProblemStatus}
        onOpenImport={() => setImportOpen(true)}
        onExportMarkdown={handleExportMarkdown}
      />

      {view === 'home' ? (
        <main className="workspace-main">
          {error && (
            <div
              className="home-container"
              style={{ paddingBottom: 0, paddingTop: 0 }}
            >
              <div
                style={{
                  padding: '10px 12px',
                  marginBottom: 16,
                  border: '1px solid var(--accent-terracotta)',
                  background: 'var(--accent-terracotta-tint)',
                  color: 'var(--accent-terracotta)',
                  borderRadius: 'var(--radius-sm)',
                }}
              >
                {error}
              </div>
            </div>
          )}

          {loadingCatalog ? (
            <div className="home-container">
              <div className="empty-state">Loading Linguistic Lab archive...</div>
            </div>
          ) : (
            <HomeView
              entries={allCatalogEntries}
              lastProblemEntry={lastProblemEntry}
              getStatus={getStatusForProblem}
              onSelectProblem={handleSelectProblem}
              onDeleteCustom={deleteCustomProblem}
              onOpenImport={() => setImportOpen(true)}
            />
          )}
        </main>
      ) : (
        <div className="app-body">
          {leftOpen ? (
            <LibrarySidebar
              entries={allCatalogEntries}
              activeProblemId={activeProblemId}
              getStatus={getStatusForProblem}
              onSelectProblem={handleSelectProblem}
              onDeleteCustom={deleteCustomProblem}
              onOpenImport={() => setImportOpen(true)}
              onCollapse={() => setLeftOpen(false)}
            />
          ) : (
            <button
              type="button"
              className="edge-rail edge-rail-left"
              onClick={() => setLeftOpen(true)}
              title="Expand Library panel (Alt+[)"
              aria-label="Expand library panel"
            >
              <ChevronRight size={14} strokeWidth={1.5} />
              <span className="edge-rail-label">Library</span>
            </button>
          )}

          <main className="workspace-main">
            <div className="workspace-inner">
              {error && (
                <div
                  style={{
                    padding: '10px 12px',
                    marginBottom: 16,
                    border: '1px solid var(--accent-terracotta)',
                    background: 'var(--accent-terracotta-tint)',
                    color: 'var(--accent-terracotta)',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  {error}
                </div>
              )}

              {loadingCatalog || loadingProblem ? (
                <div className="empty-state">Loading problem corpus...</div>
              ) : !activeProblem ? (
                <div className="empty-state">
                  Select a problem from the library or import a PDF / LaTeX file
                  to begin.
                </div>
              ) : (
                <>
                  <ProblemIntro problem={activeProblem} />

                  {activeProblem.type === 'rosetta' && (
                    <RosettaWorkspace
                      problem={activeProblem}
                      state={activeState}
                      editMode={rosettaEditMode}
                      onSetEditMode={setRosettaEditMode}
                      onGrabText={handleGrabText}
                      onUpdateState={updateActiveState}
                    />
                  )}

                  {activeProblem.type === 'kibuzi' && (
                    <KibuziWorkspace
                      problem={activeProblem}
                      state={activeState}
                      onUpdateState={updateActiveState}
                    />
                  )}

                  {activeProblem.type === 'numerals' && (
                    <NumeralsWorkspace
                      problem={activeProblem}
                      state={activeState}
                      onGrabText={handleGrabText}
                      onUpdateState={updateActiveState}
                    />
                  )}

                  {activeProblem.type === 'phonology' && (
                    <PhonologyWorkspace
                      problem={activeProblem}
                      state={activeState}
                      onGrabText={handleGrabText}
                      onUpdateState={updateActiveState}
                    />
                  )}
                </>
              )}
            </div>
          </main>

          {activeProblem &&
            (rightOpen ? (
              <RightPanel
                problem={activeProblem}
                state={activeState}
                grabbedSnippets={grabbedSnippets}
                onClearGrabbed={() => setGrabbedSnippets([])}
                onRegisterInsertHandler={handleRegisterInsertHandler}
                onRegisterQuickChips={setQuickChips}
                floatingQuickInsert={floatingQuickInsert}
                onSetFloatingQuickInsert={setFloatingQuickInsert}
                onTargetLabelChange={setActiveTargetLabel}
                onCollapse={() => setRightOpen(false)}
                onUpdateState={updateActiveState}
              />
            ) : (
              <div className="edge-rail-right-wrap">
                <button
                  type="button"
                  className="edge-rail edge-rail-right"
                  onClick={() => setRightOpen(true)}
                  title="Expand Analysis & Tasks panel (Alt+])"
                  aria-label="Expand right panel"
                >
                  <ChevronLeft size={14} strokeWidth={1.5} />
                  <span className="edge-rail-label">Tasks &amp; Glossary</span>
                </button>
                <button
                  type="button"
                  className={`edge-rail-float-btn ${floatingQuickInsert ? 'active' : ''}`}
                  onClick={() => setFloatingQuickInsert((v) => !v)}
                  title="Toggle Floating Quick Insert (Alt+Q)"
                  aria-label="Toggle Floating Quick Insert"
                >
                  <PictureInPicture2 size={13} strokeWidth={1.5} />
                </button>
              </div>
            ))}
        </div>
      )}

      {view === 'workbench' && activeProblem && floatingQuickInsert && (
        <FloatingQuickInsert
          targetLabel={activeTargetLabel}
          grabbedSnippets={grabbedSnippets}
          glossaryRows={floatingGlossaryRows}
          specialChars={floatingSpecialChars}
          onInsert={(text) => handleGrabText(text, { insert: true, copy: false })}
          onClearGrabbed={() => setGrabbedSnippets([])}
          onDock={() => {
            setFloatingQuickInsert(false);
            setRightOpen(true);
          }}
          onClose={() => setFloatingQuickInsert(false)}
        />
      )}

      {grabToast && (
        <div className="grab-toast mono" role="status" aria-live="polite">
          {grabToast}
        </div>
      )}

      {importOpen && (
        <ImportModal
          onClose={() => setImportOpen(false)}
          onImportProblem={handleImportProblem}
        />
      )}
    </div>
  );
}

export default App;
