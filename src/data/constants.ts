import type { OlympiadCode, ProblemStatus, ProblemType } from '../types/problem';
import type { GroupColorKey, MorphemeCategory } from '../types/workspace';

export const OLYMPIADS: Array<'All' | OlympiadCode> = [
  'All',
  'IOL',
  'APLO',
  'NACLO',
  'UKLO',
  'OnLing',
  'HKLO',
  'PLO',
  'OBL',
];

export const PROBLEM_TYPE_META: Record<
  ProblemType,
  { label: string; shortLabel: string; description: string }
> = {
  rosetta: {
    label: 'Rosetta Stone',
    shortLabel: 'Rosetta',
    description: 'Parallel corpus segmentation, morpheme tagging & suffix sorting',
  },
  kibuzi: {
    label: 'Kibuzi / Match',
    shortLabel: 'Kibuzi',
    description: 'Scrambled correspondence with drag-and-drop pairing, locking & grouping',
  },
  numerals: {
    label: 'Numerals',
    shortLabel: 'Numerals',
    description: 'Arithmetic equations and lists with inline value & base markers',
  },
  phonology: {
    label: 'Phonology',
    shortLabel: 'Phonology',
    description: 'Side-by-side underlying vs. surface comparison with character diffs',
  },
};

export const STATUS_META: Record<ProblemStatus, { label: string }> = {
  not_started: { label: 'Not Started' },
  in_progress: { label: 'In Progress' },
  solved: { label: 'Solved' },
};

export interface CategoryStyle {
  id: MorphemeCategory;
  label: string;
  short: string;
  color: string;
  tint: string;
  border: string;
}

export const MORPHEME_CATEGORIES: CategoryStyle[] = [
  {
    id: 'root',
    label: 'Root',
    short: 'ROOT',
    color: '#B85042',
    tint: '#F7EAE8',
    border: '#D9A69E',
  },
  {
    id: 'subject',
    label: 'Subject',
    short: 'SUBJ',
    color: '#2E5A88',
    tint: '#E9F0F6',
    border: '#A7BDD3',
  },
  {
    id: 'object',
    label: 'Object',
    short: 'OBJ',
    color: '#3B6E4C',
    tint: '#EBF3EE',
    border: '#ABC7B4',
  },
  {
    id: 'tam',
    label: 'TAM',
    short: 'TAM',
    color: '#B37D2B',
    tint: '#F6EFE2',
    border: '#D8BE94',
  },
  {
    id: 'case_class',
    label: 'Case/Class',
    short: 'CASE',
    color: '#734B6D',
    tint: '#F2ECF1',
    border: '#C3ACC0',
  },
  {
    id: 'custom',
    label: 'Custom',
    short: 'TAG',
    color: '#5E5C56',
    tint: '#ECEAE4',
    border: '#C5C1B5',
  },
];

export const CATEGORY_BY_ID: Record<MorphemeCategory, CategoryStyle> = Object.fromEntries(
  MORPHEME_CATEGORIES.map((c) => [c.id, c])
) as Record<MorphemeCategory, CategoryStyle>;

export const GROUP_COLORS: Array<{
  key: GroupColorKey;
  label: string;
  hex: string;
  tint: string;
}> = [
  { key: 'terracotta', label: 'Terracotta', hex: '#B85042', tint: '#F7EAE8' },
  { key: 'slate', label: 'Slate Blue', hex: '#2E5A88', tint: '#E9F0F6' },
  { key: 'moss', label: 'Moss Green', hex: '#3B6E4C', tint: '#EBF3EE' },
  { key: 'ochre', label: 'Ochre', hex: '#B37D2B', tint: '#F6EFE2' },
  { key: 'plum', label: 'Plum', hex: '#734B6D', tint: '#F2ECF1' },
];

export const GROUP_COLOR_BY_KEY = Object.fromEntries(
  GROUP_COLORS.map((c) => [c.key, c])
) as Record<GroupColorKey, (typeof GROUP_COLORS)[number]>;

export const IPA_QUICK_SYMBOLS: Array<{ symbol: string; title: string }> = [
  { symbol: 'ʔ', title: 'Glottal stop' },
  { symbol: 'ŋ', title: 'Velar nasal' },
  { symbol: 'ʃ', title: 'Voiceless postalveolar fricative' },
  { symbol: 'ʒ', title: 'Voiced postalveolar fricative' },
  { symbol: 'θ', title: 'Voiceless dental fricative' },
  { symbol: 'ð', title: 'Voiced dental fricative' },
  { symbol: 'ə', title: 'Schwa' },
  { symbol: 'ɾ', title: 'Alveolar tap' },
  { symbol: '∅', title: 'Zero morpheme / deletion' },
  { symbol: '→', title: 'Rewrites as / becomes' },
  { symbol: 'ˈ', title: 'Primary stress' },
  { symbol: 'ː', title: 'Length mark' },
  { symbol: 'ɯ', title: 'Close back unrounded vowel' },
  { symbol: 'ɛ', title: 'Open-mid front unrounded vowel' },
  { symbol: 'ɔ', title: 'Open-mid back rounded vowel' },
  { symbol: '#', title: 'Word boundary' },
];

export const NUMERAL_BASE_PRESETS = [
  '×20',
  '×10',
  '×12',
  '×5',
  '+15',
  '+10',
  '+5',
  '−1',
  'base',
];
