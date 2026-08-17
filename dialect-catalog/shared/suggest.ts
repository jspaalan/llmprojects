// A single "closest match" suggestion, for the brief §9 diagnostic
// requirement ("a concise correction suggestion") - dialect-agnostic (moved
// here from paired-partition-map/src/ once a second dialect needed the
// exact same logic, rather than duplicating it - see shared/text-layout.js's
// header for the same reasoning). Real edit distance, not a substring
// check - a substring check misses common single-character typos (e.g.
// "color.txt" vs "color.text", the brief's own example category), which
// defeats the entire point of offering a suggestion.
function levenshtein(a: string, b: string): number {
  const rows = a.length + 1, cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) => [i, ...Array(cols - 1).fill(0)]);
  for (let j = 0; j < cols; j++) d[0]![j] = j;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
    }
  }
  return d[rows - 1]![cols - 1]!;
}

// Returns the candidate closest to `value` by edit distance, or `null` if
// even the closest one is too different to be a useful suggestion (more
// than half the length of the longer string apart) rather than guessing.
export function closest(value: string, candidates: string[]): string | null {
  if (!candidates.length) return null;
  let best: string | null = null, bestDistance = Infinity;
  for (const candidate of candidates) {
    const distance = levenshtein(value.toLowerCase(), candidate.toLowerCase());
    if (distance < bestDistance) { best = candidate; bestDistance = distance; }
  }
  const threshold = Math.max(value.length, best!.length) / 2;
  return bestDistance <= threshold ? best : null;
}
