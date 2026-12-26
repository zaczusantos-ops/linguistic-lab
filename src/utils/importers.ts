import type { OlympiadCode, Problem, ProblemDifficulty, ProblemType } from '../types/problem';

export interface ImportDraft {
  title: string;
  olympiad: OlympiadCode;
  year: number;
  language: string;
  type: ProblemType;
  difficulty: ProblemDifficulty;
  source_url: string;
  intro: string;
  corpusA: string; // One entry per line; for rosetta/phonology, tab or " | " separates columns
  corpusB: string; // Optional second block for Kibuzi target items
  tasksText: string; // One task per line
  rawPreview: string;
}

function cleanLatexText(tex: string): string {
  return tex
    .replace(/%.*$/gm, '')
    .replace(/\\textbf\{([^}]*)\}/g, '$1')
    .replace(/\\textit\{([^}]*)\}/g, '$1')
    .replace(/\\emph\{([^}]*)\}/g, '$1')
    .replace(/\\textipa\{([^}]*)\}/g, '$1')
    .replace(/\\texttt\{([^}]*)\}/g, '$1')
    .replace(/\\underline\{([^}]*)\}/g, '$1')
    .replace(/``|''/g, '"')
    .replace(/\\&/g, '&')
    .replace(/\\%/g, '%')
    .replace(/\\_/g, '_')
    .replace(/\\,/g, ' ')
    .replace(/~/g, ' ')
    .replace(/\\[a-zA-Z]+\*?(\[[^\]]*\])?/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export function parseLatexToDraft(texContent: string, filename?: string): ImportDraft {
  const titleMatch =
    texContent.match(/\\(?:title|section\*?|problemtitle)\{([^}]+)\}/i) ||
    texContent.match(/\\textbf\{([^}]{4,80})\}/);
  const title = titleMatch
    ? cleanLatexText(titleMatch[1])
    : (filename?.replace(/\.[^.]+$/, '') || 'Imported LaTeX Problem');

  // Detect olympiad from filename or content
  const upper = `${filename || ''} ${texContent.slice(0, 600)}`.toUpperCase();
  const olympiadCandidates: OlympiadCode[] = [
    'UKLO',
    'NACLO',
    'IOL',
    'APLO',
    'OnLing',
    'HKLO',
    'PLO',
    'OBL',
  ];
  let olympiad: OlympiadCode = 'UKLO';
  for (const code of olympiadCandidates) {
    if (upper.includes(code.toUpperCase())) {
      olympiad = code;
      break;
    }
  }

  const yearMatch = `${filename || ''} ${texContent.slice(0, 600)}`.match(/(?<!\d)(199\d|20[0-3]\d)(?!\d)/);
  const year = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();

  // Extract tabular environments
  const tabularMatches = [...texContent.matchAll(/\\begin\{tabular\}\{[^}]*\}([\s\S]*?)\\end\{tabular\}/g)];
  const rowsA: string[] = [];
  const rowsB: string[] = [];

  tabularMatches.forEach((match, tableIdx) => {
    const body = match[1]
      .replace(/\\hline|\\toprule|\\midrule|\\bottomrule/g, '')
      .trim();
    const lines = body
      .split(/\\\\/)
      .map((row) =>
        row
          .split('&')
          .map((cell) => cleanLatexText(cell))
          .filter(Boolean)
      )
      .filter((cells) => cells.length > 0);

    for (const cells of lines) {
      if (tableIdx === 0) {
        rowsA.push(cells.join(' | '));
      } else {
        rowsB.push(cells.join(' | '));
      }
    }
  });

  // Extract enumerate items as tasks
  const enumMatches = [...texContent.matchAll(/\\begin\{enumerate\}([\s\S]*?)\\end\{enumerate\}/g)];
  const tasks: string[] = [];
  for (const m of enumMatches) {
    const items = m[1]
      .split(/\\item(?:\[[^\]]*\])?/)
      .map((it) => cleanLatexText(it))
      .filter(Boolean);
    tasks.push(...items);
  }

  // Extract intro before first tabular/enumerate
  const firstEnvIdx = texContent.search(/\\begin\{(tabular|enumerate)\}/);
  const introSource = firstEnvIdx > 0 ? texContent.slice(0, firstEnvIdx) : texContent.slice(0, 800);
  const intro = cleanLatexText(
    introSource
      .replace(/\\documentclass[\s\S]*?\\begin\{document\}/, '')
      .replace(/\\usepackage[^\n]*/g, '')
  );

  // Heuristic type guess
  let type: ProblemType = 'rosetta';
  if (rowsB.length >= 3 && rowsA.length >= 3) {
    type = 'kibuzi';
  } else if (rowsA.some((r) => /[+\-−×÷=]/.test(r))) {
    type = 'numerals';
  }

  return {
    title,
    olympiad,
    year,
    language: 'Unknown Language',
    type,
    difficulty: 'Intermediate',
    source_url: 'https://olimpicos.net/linguistics/',
    intro: intro || 'Review and edit the problem statement and phonetic notes below.',
    corpusA: rowsA.join('\n'),
    corpusB: rowsB.join('\n'),
    tasksText: tasks.join('\n'),
    rawPreview: texContent.slice(0, 4000),
  };
}

export function parsePlainTextToDraft(text: string, filename?: string): ImportDraft {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const title =
    filename?.replace(/\.[^.]+$/, '') ||
    (lines[0] && lines[0].length < 90 ? lines[0] : 'Imported Problem');

  const upper = `${filename || ''} ${text.slice(0, 500)}`.toUpperCase();
  const olympiadList: OlympiadCode[] = ['UKLO', 'NACLO', 'IOL', 'APLO', 'OnLing', 'HKLO', 'PLO', 'OBL'];
  let olympiad: OlympiadCode = 'UKLO';
  for (const code of olympiadList) {
    if (upper.includes(code.toUpperCase())) {
      olympiad = code;
      break;
    }
  }
  const yearMatch = `${filename || ''} ${text.slice(0, 500)}`.match(/(?<!\d)(199\d|20[0-3]\d)(?!\d)/);
  const year = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();

  const introLines: string[] = [];
  const corpusLines: string[] = [];
  const taskLines: string[] = [];

  let section: 'intro' | 'corpus' | 'tasks' = 'intro';
  for (const line of lines.slice(lines[0] === title ? 1 : 0)) {
    if (/^(task|tasks|problem|assignment|question|questions|translate|explain)/i.test(line)) {
      section = 'tasks';
    } else if (
      section === 'intro' &&
      (/\t/.test(line) || /\s\|\s/.test(line) || /\s[—–-]\s/.test(line) || /[+=×÷]/.test(line))
    ) {
      section = 'corpus';
    }

    if (section === 'intro') introLines.push(line);
    else if (section === 'corpus') corpusLines.push(line.replace(/\t+/g, ' | '));
    else taskLines.push(line);
  }

  let type: ProblemType = 'rosetta';
  if (corpusLines.some((l) => /[+×÷=]/.test(l))) {
    type = 'numerals';
  }

  return {
    title,
    olympiad,
    year,
    language: 'Unknown Language',
    type,
    difficulty: 'Intermediate',
    source_url: '',
    intro: introLines.join('\n') || 'Imported text — review blocks below.',
    corpusA: corpusLines.join('\n'),
    corpusB: '',
    tasksText: taskLines.join('\n'),
    rawPreview: text.slice(0, 4000),
  };
}

/**
 * Extracts text from a PDF file 100% locally in the browser using pdfjs-dist.
 */
export async function extractPdfText(file: File): Promise<string> {
  const pdfjsLib = await import('pdfjs-dist');
  // Use bundled worker URL compatible with Vite & GitHub Pages relative base
  const workerUrl = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const pageTexts: string[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    let lastY: number | null = null;
    let line = '';
    const pageLines: string[] = [];

    for (const rawItem of content.items) {
      if (!('str' in rawItem)) continue;
      const item = rawItem as { str: string; transform: number[] };
      const y = Math.round(item.transform[5]);
      if (lastY !== null && Math.abs(y - lastY) > 4) {
        if (line.trim()) pageLines.push(line.trim());
        line = item.str;
      } else {
        line += (line && !line.endsWith(' ') && !item.str.startsWith(' ') ? ' ' : '') + item.str;
      }
      lastY = y;
    }
    if (line.trim()) pageLines.push(line.trim());
    pageTexts.push(pageLines.join('\n'));
  }

  return pageTexts.join('\n\n');
}

function splitPairLine(line: string): [string, string, string?] {
  if (line.includes('|')) {
    const parts = line.split('|').map((s) => s.trim());
    return [parts[0] || '', parts[1] || '', parts[2]];
  }
  if (line.includes('\t')) {
    const parts = line.split('\t').map((s) => s.trim());
    return [parts[0] || '', parts[1] || '', parts[2]];
  }
  const dashSplit = line.split(/\s+[—–-]\s+/);
  if (dashSplit.length >= 2) {
    return [dashSplit[0].trim(), dashSplit.slice(1).join(' — ').trim()];
  }
  return [line.trim(), ''];
}

export function draftToProblem(draft: ImportDraft): Problem {
  const slug = draft.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 36);
  const id = `custom-${draft.olympiad.toLowerCase()}-${draft.year}-${slug || Date.now()}`;

  const corpusALines = draft.corpusA
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const corpusBLines = draft.corpusB
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const tasks = draft.tasksText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((prompt, idx) => ({
      id: `t${idx + 1}`,
      label: `${idx + 1}`,
      prompt: prompt.replace(/^[\d.)\]]+\s*/, ''),
    }));

  const base = {
    id,
    title: draft.title.trim() || 'Untitled Problem',
    olympiad: draft.olympiad,
    year: Number(draft.year) || new Date().getFullYear(),
    language: draft.language.trim() || 'Unknown Language',
    difficulty: draft.difficulty,
    source_url: draft.source_url.trim() || undefined,
    intro: draft.intro.trim(),
    tasks,
    isCustom: true,
  };

  if (draft.type === 'kibuzi') {
    return {
      ...base,
      type: 'kibuzi',
      corpus: {
        sourceLabel: draft.language || 'Source Language',
        targetLabel: 'Translations (Scrambled)',
        sourceItems: corpusALines.map((text, idx) => ({
          id: `s-${idx + 1}`,
          text,
        })),
        targetItems: corpusBLines.map((text, idx) => ({
          id: `t-${idx + 1}`,
          label: String.fromCharCode(65 + (idx % 26)),
          text,
        })),
      },
    };
  }

  if (draft.type === 'numerals') {
    return {
      ...base,
      type: 'numerals',
      corpus: {
        kind: corpusALines.some((l) => /[=+\-−×÷]/.test(l)) ? 'equations' : 'list',
        entries: corpusALines.map((line, idx) => {
          const [expression, hint] = splitPairLine(line);
          return {
            id: `n-${idx + 1}`,
            expression: expression || line,
            hint: hint || undefined,
          };
        }),
      },
    };
  }

  if (draft.type === 'phonology') {
    return {
      ...base,
      type: 'phonology',
      corpus: {
        formALabel: 'Form A (Source / Underlying)',
        formBLabel: 'Form B (Surface)',
        entries: corpusALines.map((line, idx) => {
          const [formA, formB, gloss] = splitPairLine(line);
          return {
            id: `p-${idx + 1}`,
            formA,
            formB,
            gloss,
          };
        }),
      },
    };
  }

  return {
    ...base,
    type: 'rosetta',
    corpus: {
      sourceLabel: draft.language || 'Source Language',
      targetLabel: 'Translation',
      entries: corpusALines.map((line, idx) => {
        const [source, target, note] = splitPairLine(line);
        return {
          id: `r-${idx + 1}`,
          source,
          target,
          note,
        };
      }),
    },
  };
}
