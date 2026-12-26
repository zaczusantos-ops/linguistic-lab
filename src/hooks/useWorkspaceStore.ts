import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CatalogEntry, CatalogIndex, Problem, ProblemStatus } from '../types/problem';
import {
  createEmptyWorkspaceState,
  type ProblemWorkspaceState,
} from '../types/workspace';

const STORAGE_STATES_KEY = 'linguistic-lab:workspaces:v1';
const STORAGE_CUSTOM_PROBLEMS_KEY = 'linguistic-lab:custom-problems:v1';
const STORAGE_ACTIVE_PROBLEM_KEY = 'linguistic-lab:active-problem:v1';

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function useWorkspaceStore() {
  const [catalogEntries, setCatalogEntries] = useState<CatalogEntry[]>([]);
  const [customProblems, setCustomProblems] = useState<Record<string, Problem>>(() =>
    readJsonStorage<Record<string, Problem>>(STORAGE_CUSTOM_PROBLEMS_KEY, {})
  );
  const [problemCache, setProblemCache] = useState<Record<string, Problem>>({});
  const [workspaceStates, setWorkspaceStates] = useState<
    Record<string, ProblemWorkspaceState>
  >(() =>
    readJsonStorage<Record<string, ProblemWorkspaceState>>(STORAGE_STATES_KEY, {})
  );
  const [activeProblemId, setActiveProblemId] = useState<string>(() =>
    localStorage.getItem(STORAGE_ACTIVE_PROBLEM_KEY) || ''
  );
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [loadingProblem, setLoadingProblem] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load static catalog.json once on mount
  useEffect(() => {
    let cancelled = false;
    async function loadCatalog() {
      setLoadingCatalog(true);
      try {
        const res = await fetch('./data/catalog.json');
        if (!res.ok) throw new Error(`Failed to load catalog (${res.status})`);
        const data = (await res.json()) as CatalogIndex;
        if (!cancelled) {
          setCatalogEntries(data.problems || []);
          setActiveProblemId((prev) => {
            if (prev) return prev;
            return data.problems?.[0]?.id || '';
          });
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load catalog');
        }
      } finally {
        if (!cancelled) setLoadingCatalog(false);
      }
    }
    loadCatalog();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist workspace states
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_STATES_KEY, JSON.stringify(workspaceStates));
    } catch {
      // Ignore quota errors gracefully
    }
  }, [workspaceStates]);

  // Persist custom problems
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_CUSTOM_PROBLEMS_KEY,
        JSON.stringify(customProblems)
      );
    } catch {
      // Ignore quota errors gracefully
    }
  }, [customProblems]);

  // Persist active problem id
  useEffect(() => {
    if (activeProblemId) {
      localStorage.setItem(STORAGE_ACTIVE_PROBLEM_KEY, activeProblemId);
    }
  }, [activeProblemId]);

  // Combine static catalog + custom imported problems
  const allCatalogEntries = useMemo<CatalogEntry[]>(() => {
    const customEntries: CatalogEntry[] = Object.values(customProblems).map((p) => ({
      id: p.id,
      title: p.title,
      olympiad: p.olympiad,
      year: p.year,
      language: p.language,
      type: p.type,
      difficulty: p.difficulty,
      source_url: p.source_url,
      isCustom: true,
    }));
    const staticIds = new Set(catalogEntries.map((e) => e.id));
    return [
      ...customEntries.filter((c) => !staticIds.has(c.id)),
      ...catalogEntries,
    ];
  }, [catalogEntries, customProblems]);

  // Fetch active problem JSON if not in customProblems or cache
  useEffect(() => {
    if (!activeProblemId) return;
    if (customProblems[activeProblemId] || problemCache[activeProblemId]) return;

    const entry = catalogEntries.find((e) => e.id === activeProblemId);
    if (!entry || !entry.path) return;

    let cancelled = false;
    async function loadProblem() {
      setLoadingProblem(true);
      setError(null);
      try {
        const res = await fetch(`./${entry!.path}`);
        if (!res.ok) throw new Error(`Failed to load problem (${res.status})`);
        const problem = (await res.json()) as Problem;
        if (!cancelled) {
          setProblemCache((prev) => ({ ...prev, [problem.id]: problem }));
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load problem');
        }
      } finally {
        if (!cancelled) setLoadingProblem(false);
      }
    }
    loadProblem();
    return () => {
      cancelled = true;
    };
  }, [activeProblemId, catalogEntries, customProblems, problemCache]);

  const activeProblem: Problem | null = useMemo(() => {
    if (!activeProblemId) return null;
    return customProblems[activeProblemId] || problemCache[activeProblemId] || null;
  }, [activeProblemId, customProblems, problemCache]);

  const activeState: ProblemWorkspaceState = useMemo(() => {
    if (!activeProblemId) return createEmptyWorkspaceState();
    return workspaceStates[activeProblemId] || createEmptyWorkspaceState();
  }, [activeProblemId, workspaceStates]);

  const updateActiveState = useCallback(
    (updater: (prev: ProblemWorkspaceState) => ProblemWorkspaceState) => {
      if (!activeProblemId) return;
      setWorkspaceStates((prev) => {
        const current = prev[activeProblemId] || createEmptyWorkspaceState();
        const next = updater(current);
        // Auto-promote status from not_started -> in_progress when user starts working
        const autoStatus: ProblemStatus =
          current.status === 'not_started' && next.status === 'not_started'
            ? 'in_progress'
            : next.status;
        return {
          ...prev,
          [activeProblemId]: {
            ...next,
            status: autoStatus,
            updatedAt: new Date().toISOString(),
          },
        };
      });
    },
    [activeProblemId]
  );

  const setProblemStatus = useCallback(
    (status: ProblemStatus) => {
      if (!activeProblemId) return;
      setWorkspaceStates((prev) => {
        const current = prev[activeProblemId] || createEmptyWorkspaceState();
        return {
          ...prev,
          [activeProblemId]: {
            ...current,
            status,
            updatedAt: new Date().toISOString(),
          },
        };
      });
    },
    [activeProblemId]
  );

  const addCustomProblem = useCallback((problem: Problem) => {
    setCustomProblems((prev) => ({ ...prev, [problem.id]: problem }));
    setActiveProblemId(problem.id);
  }, []);

  const deleteCustomProblem = useCallback(
    (id: string) => {
      setCustomProblems((prev) => {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });
      setWorkspaceStates((prev) => {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });
      if (activeProblemId === id) {
        setActiveProblemId(catalogEntries[0]?.id || '');
      }
    },
    [activeProblemId, catalogEntries]
  );

  const getStatusForProblem = useCallback(
    (id: string): ProblemStatus => workspaceStates[id]?.status || 'not_started',
    [workspaceStates]
  );

  return {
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
  };
}
