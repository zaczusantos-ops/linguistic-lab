import type { Problem, RosettaEntry } from '../types/problem';
import type { MorphemeCategory, MorphemeTagRecord } from '../types/workspace';

export interface MorphemeSegment {
  text: string;
  start: number;
  end: number;
}

/**
 * Splits a word into segments given sorted cut positions (character indices).
 * Grapheme-safe via Array.from for UTF-8 / IPA diacritic sequences.
 */
export function splitWordByCuts(word: string, cuts: number[] = []): MorphemeSegment[] {
  const chars = Array.from(word);
  if (chars.length === 0) return [];
  const validCuts = Array.from(
    new Set(cuts.filter((idx) => idx > 0 && idx < chars.length))
  ).sort((a, b) => a - b);

  const segments: MorphemeSegment[] = [];
  let cursor = 0;
  for (const cut of validCuts) {
    segments.push({
      text: chars.slice(cursor, cut).join(''),
      start: cursor,
      end: cut,
    });
    cursor = cut;
  }
  segments.push({
    text: chars.slice(cursor).join(''),
    start: cursor,
    end: chars.length,
  });
  return segments;
}

export function toggleCutIndex(cuts: number[] = [], index: number): number[] {
  if (cuts.includes(index)) {
    return cuts.filter((i) => i !== index);
  }
  return [...cuts, index].sort((a, b) => a - b);
}

export interface AutoHighlightSpan {
  text: string;
  start: number;
  end: number;
  matchedKey?: string;
  tag?: MorphemeTagRecord;
}

/**
 * Given a segment (or whole uncut word) and the map of tagged morphemes,
 * finds exact segment match first; if uncut, highlights non-overlapping occurrences
 * of any tagged morpheme (longest-match first) for automatic propagation across the corpus.
 */
export function highlightPropagatedTags(
  segmentText: string,
  morphemeTags: Record<string, MorphemeTagRecord>
): AutoHighlightSpan[] {
  const lower = segmentText.toLowerCase();
  if (morphemeTags[lower]) {
    return [
      {
        text: segmentText,
        start: 0,
        end: segmentText.length,
        matchedKey: lower,
        tag: morphemeTags[lower],
      },
    ];
  }

  const keys = Object.keys(morphemeTags)
    .filter((k) => k.length > 0)
    .sort((a, b) => b.length - a.length);

  if (keys.length === 0) {
    return [{ text: segmentText, start: 0, end: segmentText.length }];
  }

  const spans: AutoHighlightSpan[] = [];
  let i = 0;
  while (i < segmentText.length) {
    let matched: string | null = null;
    for (const key of keys) {
      if (lower.startsWith(key, i)) {
        matched = key;
        break;
      }
    }
    if (matched) {
      spans.push({
        text: segmentText.slice(i, i + matched.length),
        start: i,
        end: i + matched.length,
        matchedKey: matched,
        tag: morphemeTags[matched],
      });
      i += matched.length;
    } else {
      const last = spans[spans.length - 1];
      if (last && !last.matchedKey) {
        last.text += segmentText[i];
        last.end = i + 1;
      } else {
        spans.push({
          text: segmentText[i],
          start: i,
          end: i + 1,
        });
      }
      i += 1;
    }
  }
  return spans;
}

export interface GlossaryRow {
  morpheme: string;
  category: MorphemeCategory;
  gloss: string;
  customLabel?: string;
  count: number;
}

/**
 * Computes live frequency of every tagged morpheme across the active problem's corpus
 * (counting both explicit cut segments and propagated substring matches in uncut forms).
 */
export function buildGlossaryRows(
  problem: Problem,
  cuts: Record<string, number[]>,
  morphemeTags: Record<string, MorphemeTagRecord>,
  rosettaEntriesOverride?: RosettaEntry[]
): GlossaryRow[] {
  const counts: Record<string, number> = {};
  for (const key of Object.keys(morphemeTags)) {
    counts[key] = 0;
  }

  const textsToScan: Array<{ key: string; text: string }> = [];
  if (problem.type === 'rosetta') {
    const entries = rosettaEntriesOverride ?? problem.corpus.entries;
    for (const entry of entries) {
      const words = entry.source.split(/\s+/).filter(Boolean);
      words.forEach((w, wi) => {
        textsToScan.push({ key: `${entry.id}:${wi}`, text: w });
      });
    }
  } else if (problem.type === 'phonology') {
    for (const entry of problem.corpus.entries) {
      textsToScan.push({ key: `${entry.id}:A`, text: entry.formA });
      textsToScan.push({ key: `${entry.id}:B`, text: entry.formB });
    }
  } else if (problem.type === 'kibuzi') {
    for (const item of problem.corpus.sourceItems) {
      item.text
        .replace(/[.,!?;:]/g, '')
        .split(/\s+/)
        .filter(Boolean)
        .forEach((w, wi) => {
          textsToScan.push({ key: `${item.id}:${wi}`, text: w });
        });
    }
  } else if (problem.type === 'numerals') {
    for (const entry of problem.corpus.entries) {
      entry.expression
        .split(/[\s+\-−×÷=()]+/)
        .filter(Boolean)
        .forEach((w, wi) => {
          textsToScan.push({ key: `${entry.id}:${wi}`, text: w });
        });
    }
  }

  for (const item of textsToScan) {
    const wordCuts = cuts[item.key] || [];
    const segments = splitWordByCuts(item.text, wordCuts);
    for (const seg of segments) {
      const spans = highlightPropagatedTags(seg.text, morphemeTags);
      for (const sp of spans) {
        if (sp.matchedKey && counts[sp.matchedKey] !== undefined) {
          counts[sp.matchedKey] += 1;
        }
      }
    }
  }

  return Object.entries(morphemeTags)
    .map(([morpheme, record]) => ({
      morpheme,
      category: record.category,
      gloss: record.gloss,
      customLabel: record.customLabel,
      count: counts[morpheme] ?? 0,
    }))
    .sort((a, b) => b.count - a.count || a.morpheme.localeCompare(b.morpheme));
}

/**
 * Reverse-string key for linguistic suffix sorting (orders by end of word).
 */
export function reverseString(input: string): string {
  return Array.from(input.toLowerCase()).reverse().join('');
}

/**
 * Extracts unique non-ASCII / IPA / diacritic characters (including combining marks
 * grouped with their base letter when relevant) present in a problem's source corpus,
 * so students can insert hard-to-type symbols with a single click.
 */
export function extractProblemSpecialChars(
  problem: Problem,
  rosettaEntriesOverride?: RosettaEntry[],
  limit = 24
): string[] {
  const chunks: string[] = [];
  if (problem.type === 'rosetta') {
    const entries = rosettaEntriesOverride ?? problem.corpus.entries;
    entries.forEach((e) => chunks.push(e.source));
  } else if (problem.type === 'kibuzi') {
    problem.corpus.sourceItems.forEach((i) => chunks.push(i.text));
  } else if (problem.type === 'numerals') {
    problem.corpus.entries.forEach((e) => chunks.push(e.expression));
  } else if (problem.type === 'phonology') {
    problem.corpus.entries.forEach((e) => {
      chunks.push(e.formA);
      chunks.push(e.formB);
    });
  }

  const text = chunks.join(' ');
  const seen = new Set<string>();
  const result: string[] = [];

  // Use Intl.Segmenter when available so base + combining diacritics stay together (e.g. "á̰")
  const graphemes: string[] =
    typeof Intl !== 'undefined' && 'Segmenter' in Intl
      ? Array.from(
          new (Intl as unknown as {
            Segmenter: new (
              locale?: string,
              opts?: { granularity: string }
            ) => { segment: (s: string) => Iterable<{ segment: string }> };
          }).Segmenter(undefined, { granularity: 'grapheme' }).segment(text),
          (s) => s.segment
        )
      : Array.from(text);

  for (const g of graphemes) {
    if (!g || /^\s+$/.test(g)) continue;
    // Skip plain printable ASCII letters, digits, and standard punctuation
    if (/^[\x20-\x7E]$/.test(g)) continue;
    // Skip common typographic punctuation that isn't linguistic orthography/IPA
    if (/^[—–•·‘’“”„…×÷−+]+$/.test(g)) continue;
    if (!seen.has(g)) {
      seen.add(g);
      result.push(g);
      if (result.length >= limit) break;
    }
  }

  return result;
}
