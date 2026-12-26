export interface DiffChar {
  char: string;
  kind: 'equal' | 'changed' | 'inserted' | 'deleted';
}

export interface PairDiffResult {
  left: DiffChar[];
  right: DiffChar[];
  summary: string[];
}

/**
 * Character-level LCS diff between two phonological forms (e.g. Nominative vs Possessive)
 * so stems, voicing alternations, and harmonizing suffixes stand out cleanly.
 */
export function diffPhonologyPair(formA: string, formB: string): PairDiffResult {
  const a = Array.from(formA);
  const b = Array.from(formB);
  const m = a.length;
  const n = b.length;

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const left: DiffChar[] = [];
  const right: DiffChar[] = [];
  const summary: string[] = [];

  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      left.push({ char: a[i], kind: 'equal' });
      right.push({ char: b[j], kind: 'equal' });
      i++;
      j++;
    } else if (dp[i + 1][j] === dp[i][j + 1]) {
      // Substitution (e.g. p -> b, t -> d, ç -> c, k -> g)
      left.push({ char: a[i], kind: 'changed' });
      right.push({ char: b[j], kind: 'changed' });
      summary.push(`${a[i]} → ${b[j]}`);
      i++;
      j++;
    } else if (dp[i + 1][j] > dp[i][j + 1]) {
      left.push({ char: a[i], kind: 'deleted' });
      summary.push(`−${a[i]}`);
      i++;
    } else {
      right.push({ char: b[j], kind: 'inserted' });
      summary.push(`+${b[j]}`);
      j++;
    }
  }

  const extraDel: string[] = [];
  while (i < m) {
    left.push({ char: a[i], kind: 'deleted' });
    extraDel.push(a[i]);
    i++;
  }
  if (extraDel.length > 0) summary.push(`−${extraDel.join('')}`);

  const extraIns: string[] = [];
  while (j < n) {
    right.push({ char: b[j], kind: 'inserted' });
    extraIns.push(b[j]);
    j++;
  }
  if (extraIns.length > 0) summary.push(`+${extraIns.join('')}`);

  return { left, right, summary };
}
