import type { ProblemStatus, RosettaEntry } from './problem';

export type MorphemeCategory =
  | 'root'
  | 'subject'
  | 'object'
  | 'tam'
  | 'case_class'
  | 'custom';

export type GroupColorKey =
  | 'terracotta'
  | 'slate'
  | 'moss'
  | 'ochre'
  | 'plum';

export interface MorphemeTagRecord {
  category: MorphemeCategory;
  gloss: string;
  customLabel?: string;
}

export interface KibuziPair {
  id: string;
  sourceId: string;
  targetId: string;
  locked: boolean;
  hypothesis: boolean;
  note?: string;
}

export interface NumeralTermAnnotation {
  value: string;
  operator?: string; // e.g., "×20", "+15", "+5"
}

export interface FormalRule {
  id: string;
  formula: string;
  explanation: string;
}

export interface ProblemWorkspaceState {
  status: ProblemStatus;
  /** Map of entryId (or entryId:wordIndex) -> sorted array of character split indices */
  cuts: Record<string, number[]>;
  /** Map of exact lowercase morpheme text -> MorphemeTagRecord */
  morphemeTags: Record<string, MorphemeTagRecord>;
  /** Kibuzi mode state */
  kibuziPairs: KibuziPair[];
  /** Card color-group tags by itemId (source or target) */
  cardColors: Record<string, GroupColorKey>;
  /** Numerals inline annotations: keyed by `${entryId}::${tokenIndex}` or exact token text */
  numeralTermAnnotations: Record<string, NumeralTermAnnotation>;
  /** Numerals per-line total/check annotation */
  numeralLineNotes: Record<string, string>;
  /** Phonology row environment tags / notes */
  phonologyRowNotes: Record<string, string>;
  /** Structured formal rules in right panel */
  rules: FormalRule[];
  /** Freeform scratchpad notes */
  scratchpad: string;
  /** User answers to tasks, keyed by task.id */
  taskAnswers: Record<string, string>;
  /** Optional local override for Rosetta Stone corpus entries (to fix PDF extraction glitches) */
  rosettaEntriesOverride?: RosettaEntry[];
  /** Last updated timestamp */
  updatedAt: string;
}

export function createEmptyWorkspaceState(): ProblemWorkspaceState {
  return {
    status: 'not_started',
    cuts: {},
    morphemeTags: {},
    kibuziPairs: [],
    cardColors: {},
    numeralTermAnnotations: {},
    numeralLineNotes: {},
    phonologyRowNotes: {},
    rules: [],
    scratchpad: '',
    taskAnswers: {},
    updatedAt: new Date().toISOString(),
  };
}
