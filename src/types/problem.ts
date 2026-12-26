export type OlympiadCode =
  | 'UKLO'
  | 'NACLO'
  | 'IOL'
  | 'APLO'
  | 'OnLing'
  | 'HKLO'
  | 'PLO'
  | 'OBL';

export type ProblemType = 'rosetta' | 'kibuzi' | 'numerals' | 'phonology';

export type ProblemDifficulty = 'Foundation' | 'Intermediate' | 'Advanced' | 'Olympiad';

export type ProblemStatus = 'not_started' | 'in_progress' | 'solved';

export interface CatalogEntry {
  id: string;
  title: string;
  olympiad: OlympiadCode;
  year: number;
  language: string;
  type: ProblemType;
  difficulty: ProblemDifficulty;
  round?: string;
  problem_number?: string;
  source_url?: string;
  pdf_url?: string;
  solution_pdf_url?: string;
  path?: string;
  isCustom?: boolean;
}

export interface CatalogIndex {
  version: string;
  updated_at: string;
  problems: CatalogEntry[];
}

export interface RosettaEntry {
  id: string;
  source: string;
  target: string;
  note?: string;
}

export interface RosettaCorpus {
  sourceLabel: string;
  targetLabel: string;
  entries: RosettaEntry[];
}

export interface KibuziItem {
  id: string;
  label?: string;
  text: string;
}

export interface KibuziCorpus {
  sourceLabel: string;
  targetLabel: string;
  sourceItems: KibuziItem[];
  targetItems: KibuziItem[];
}

export interface NumeralsEntry {
  id: string;
  expression: string;
  hint?: string;
}

export interface NumeralsCorpus {
  kind: 'equations' | 'list';
  entries: NumeralsEntry[];
}

export interface PhonologyEntry {
  id: string;
  formA: string;
  formB: string;
  gloss?: string;
}

export interface PhonologyCorpus {
  formALabel: string;
  formBLabel: string;
  entries: PhonologyEntry[];
}

export interface TaskItem {
  id: string;
  label: string;
  prompt: string;
}

export interface ProblemSolution {
  notes?: string;
  answers: Record<string, string>;
}

export interface BaseProblem {
  id: string;
  title: string;
  olympiad: OlympiadCode;
  year: number;
  language: string;
  difficulty: ProblemDifficulty;
  round?: string;
  problem_number?: string;
  source_url?: string;
  pdf_url?: string;
  solution_pdf_url?: string;
  intro: string;
  tasks: TaskItem[];
  solution?: ProblemSolution;
  isCustom?: boolean;
}

export interface RosettaProblem extends BaseProblem {
  type: 'rosetta';
  corpus: RosettaCorpus;
}

export interface KibuziProblem extends BaseProblem {
  type: 'kibuzi';
  corpus: KibuziCorpus;
}

export interface NumeralsProblem extends BaseProblem {
  type: 'numerals';
  corpus: NumeralsCorpus;
}

export interface PhonologyProblem extends BaseProblem {
  type: 'phonology';
  corpus: PhonologyCorpus;
}

export type Problem =
  | RosettaProblem
  | KibuziProblem
  | NumeralsProblem
  | PhonologyProblem;
