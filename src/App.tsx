import { useMemo, useState } from 'react';
import { Header } from './components/Header';
import { HomeView } from './components/HomeView';
import { LibrarySidebar } from './components/LibrarySidebar';
import { ProblemIntro } from './components/ProblemIntro';
import { RightPanel } from './components/RightPanel';
import { ImportModal } from './components/ImportModal';
import { RosettaWorkspace } from './components/workspaces/RosettaWorkspace';
import { KibuziWorkspace } from './components/workspaces/KibuziWorkspace';
import { NumeralsWorkspace } from './components/workspaces/NumeralsWorkspace';
import { PhonologyWorkspace } from './components/workspaces/PhonologyWorkspace';
import { useWorkspaceStore } from './hooks/useWorkspaceStore';
import {
  downloadMarkdown,
  exportWorkspaceToMarkdown,
} from './utils/markdownExport';
import type { Problem } from './types/problem';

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
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [importOpen, setImportOpen] = useState(false);
  const [rosettaEditMode, setRosettaEditMode] = useState(false);

  const lastProblemEntry = useMemo(
    () => allCatalogEntries.find((e) => e.id === activeProblemId) || null,
    [allCatalogEntries, activeProblemId]
  );

  const handleSelectProblem = (id: string) => {
    setActiveProblemId(id);
    setRosettaEditMode(false);
    setView('workbench');
  };

  const handleImportProblem = (problem: Problem) => {
    addCustomProblem(problem);
    setRosettaEditMode(false);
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
          {leftOpen && (
            <LibrarySidebar
              entries={allCatalogEntries}
              activeProblemId={activeProblemId}
              getStatus={getStatusForProblem}
              onSelectProblem={handleSelectProblem}
              onDeleteCustom={deleteCustomProblem}
              onOpenImport={() => setImportOpen(true)}
            />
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
                      onUpdateState={updateActiveState}
                    />
                  )}

                  {activeProblem.type === 'phonology' && (
                    <PhonologyWorkspace
                      problem={activeProblem}
                      state={activeState}
                      onUpdateState={updateActiveState}
                    />
                  )}
                </>
              )}
            </div>
          </main>

          {rightOpen && activeProblem && (
            <RightPanel
              problem={activeProblem}
              state={activeState}
              onUpdateState={updateActiveState}
            />
          )}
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
