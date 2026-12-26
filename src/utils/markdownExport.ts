import type { Problem } from '../types/problem';
import type { ProblemWorkspaceState } from '../types/workspace';
import { CATEGORY_BY_ID, PROBLEM_TYPE_META, STATUS_META } from '../data/constants';
import { buildGlossaryRows, splitWordByCuts } from './morpheme';

export function exportWorkspaceToMarkdown(
  problem: Problem,
  state: ProblemWorkspaceState
): string {
  const lines: string[] = [];
  lines.push(`# ${problem.title}`);
  lines.push('');
  lines.push(
    `- **Olympiad:** ${problem.olympiad} (${problem.year}) | **Language:** ${problem.language} | **Format:** ${PROBLEM_TYPE_META[problem.type].label}`
  );
  lines.push(`- **Status:** ${STATUS_META[state.status].label}`);
  if (problem.source_url) {
    lines.push(`- **Source:** ${problem.source_url}`);
  }
  lines.push('');

  // Segmented corpus (for Rosetta)
  if (problem.type === 'rosetta') {
    const rosettaEntries = state.rosettaEntriesOverride ?? problem.corpus.entries;
    lines.push('## Segmented Corpus');
    lines.push('');
    lines.push(`| # | ${problem.corpus.sourceLabel} | ${problem.corpus.targetLabel} |`);
    lines.push('| --- | --- | --- |');
    rosettaEntries.forEach((entry, idx) => {
      const words = entry.source.split(/\s+/).filter(Boolean);
      const segmented = words
        .map((w, wi) =>
          splitWordByCuts(w, state.cuts[`${entry.id}:${wi}`] || [])
            .map((s) => s.text)
            .join('-')
        )
        .join(' ');
      lines.push(`| ${idx + 1} | \`${segmented}\` | ${entry.target} |`);
    });
    lines.push('');
  }

  // Kibuzi Pairs
  if (problem.type === 'kibuzi' && state.kibuziPairs.length > 0) {
    lines.push('## Matched Pairs');
    lines.push('');
    lines.push('| State | Source | Translation |');
    lines.push('| --- | --- | --- |');
    const srcMap = new Map(problem.corpus.sourceItems.map((s) => [s.id, s]));
    const tgtMap = new Map(problem.corpus.targetItems.map((t) => [t.id, t]));
    for (const pair of state.kibuziPairs) {
      const s = srcMap.get(pair.sourceId);
      const t = tgtMap.get(pair.targetId);
      if (!s || !t) continue;
      const badge = pair.locked
        ? 'Confirmed'
        : pair.hypothesis
          ? 'Hypothesis'
          : 'Draft';
      lines.push(
        `| ${badge} | \`${s.text}\` | ${t.label ? `(${t.label}) ` : ''}${t.text} |`
      );
    }
    lines.push('');
  }

  // Numerals annotations
  if (problem.type === 'numerals') {
    const annotatedTerms = Object.entries(state.numeralTermAnnotations).filter(
      ([, v]) => v.value || v.operator
    );
    if (annotatedTerms.length > 0) {
      lines.push('## Deduced Numeral Values');
      lines.push('');
      lines.push('| Term | Value | Base / Marker |');
      lines.push('| --- | --- | --- |');
      for (const [term, ann] of annotatedTerms) {
        lines.push(`| \`${term}\` | ${ann.value || '—'} | ${ann.operator || '—'} |`);
      }
      lines.push('');
    }
  }

  // Phonology notes
  if (problem.type === 'phonology') {
    lines.push('## Phonological Comparison');
    lines.push('');
    lines.push(
      `| ${problem.corpus.formALabel} | ${problem.corpus.formBLabel} | Gloss | Notes |`
    );
    lines.push('| --- | --- | --- | --- |');
    for (const entry of problem.corpus.entries) {
      lines.push(
        `| \`${entry.formA}\` | \`${entry.formB}\` | ${entry.gloss || ''} | ${state.phonologyRowNotes[entry.id] || ''} |`
      );
    }
    lines.push('');
  }

  // Glossary
  const glossary = buildGlossaryRows(
    problem,
    state.cuts,
    state.morphemeTags,
    state.rosettaEntriesOverride
  );
  if (glossary.length > 0) {
    lines.push('## Glossary');
    lines.push('');
    lines.push('| Morpheme | Category | Gloss | Count |');
    lines.push('| --- | --- | --- | ---: |');
    for (const row of glossary) {
      const catLabel =
        row.category === 'custom' && row.customLabel
          ? row.customLabel
          : CATEGORY_BY_ID[row.category].label;
      lines.push(`| \`${row.morpheme}\` | ${catLabel} | ${row.gloss || '—'} | ${row.count} |`);
    }
    lines.push('');
  }

  // Formal Rules
  if (state.rules.length > 0) {
    lines.push('## Phonological & Morphological Rules');
    lines.push('');
    for (const rule of state.rules) {
      lines.push(`- \`${rule.formula}\`${rule.explanation ? ` — ${rule.explanation}` : ''}`);
    }
    lines.push('');
  }

  // Scratchpad
  if (state.scratchpad.trim()) {
    lines.push('## Field Notes');
    lines.push('');
    lines.push(state.scratchpad.trim());
    lines.push('');
  }

  // Tasks & Answers
  if (problem.tasks.length > 0) {
    lines.push('## Tasks & Solutions');
    lines.push('');
    for (const task of problem.tasks) {
      lines.push(`### ${task.label}. ${task.prompt}`);
      const ans = state.taskAnswers[task.id]?.trim();
      lines.push(ans ? `> ${ans}` : '> *(No answer recorded)*');
      lines.push('');
    }
  }

  return lines.join('\n');
}

export function downloadMarkdown(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
