export const normalizeText = (input: string): string =>
  input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");

export const titleCase = (input: string): string =>
  input
    .split(/\s+/)
    .filter(Boolean)
    .map((part, index) => {
      if (/^(s\d{1,2}e\d{1,2}|s\d{1,2})$/i.test(part)) return part.toUpperCase();
      if (index > 0 && /^(and|or|the|a|an|of|in|on|to|pa|på)$/i.test(part)) return part.toLowerCase();
      return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
    })
    .join(" ")
    .replace(/\bIi\b/g, "II")
    .replace(/\bIii\b/g, "III")
    .replace(/\bS\b/g, "s");

export const levenshtein = (a: string, b: string): number => {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const matrix = Array.from({ length: rows }, () => Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i += 1) matrix[i]![0] = i;
  for (let j = 0; j < cols; j += 1) matrix[0]![j] = j;
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i]![j] = Math.min(
        matrix[i - 1]![j]! + 1,
        matrix[i]![j - 1]! + 1,
        matrix[i - 1]![j - 1]! + cost
      );
    }
  }
  return matrix[a.length]![b.length]!;
};

export const similarityScore = (a: string, b: string): number => {
  const left = normalizeText(a);
  const right = normalizeText(b);
  if (!left || !right) return 0;
  if (left === right) return 1;
  const distance = levenshtein(left, right);
  return Math.max(0, 1 - distance / Math.max(left.length, right.length));
};

/**
 * Validate an IMDb id, rejecting placeholders like "tt...", "tt", "tt0000000", and empty strings.
 * BoxShelf must never treat a placeholder as a successful match.
 */
export const isValidImdbId = (value?: string): boolean => {
  const trimmed = (value ?? "").trim();
  if (!/^tt\d{7,}$/.test(trimmed)) return false;
  if (/^tt0+$/.test(trimmed)) return false; // tt0000000-style placeholder
  return true;
};

export const stableId = (input: string): string => {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
};
