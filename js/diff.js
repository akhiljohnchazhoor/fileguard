/**
 * FileGuard — line-by-line text diff using a Longest Common Subsequence (LCS).
 *
 * Pure module: no DOM or browser APIs. Callers are responsible for reading
 * and validating files before passing their lines here.
 */

/**
 * Maximum number of lines allowed on either side of a comparison.
 * LCS is O(N * M), so comparisons above this limit are refused.
 */
export const MAX_DIFF_LINES = 5000;

/**
 * @typedef {'unchanged' | 'added' | 'removed'} DiffLineType
 */

/**
 * @typedef {Object} DiffLine
 * @property {DiffLineType} type
 * @property {string} text
 * @property {number | null} oldLineNumber 1-based line number in the old file, if any.
 * @property {number | null} newLineNumber 1-based line number in the new file, if any.
 */

/**
 * Compare two arrays of lines with an LCS algorithm.
 *
 * Returns one entry per line in display order: unchanged lines are shared,
 * removed lines exist only in the old file, and added lines exist only in the
 * new file. Refuses comparisons where either side exceeds {@link MAX_DIFF_LINES}.
 *
 * @param {string[]} oldLines Lines from the old version.
 * @param {string[]} newLines Lines from the new version.
 * @returns {DiffLine[]} Line-by-line diff result.
 * @throws {TypeError} When either argument is not an array of strings.
 * @throws {Error} When either file has more than {@link MAX_DIFF_LINES} lines.
 */
export function diffLines(oldLines, newLines) {
  if (
    !Array.isArray(oldLines) ||
    !Array.isArray(newLines) ||
    !oldLines.every((line) => typeof line === 'string') ||
    !newLines.every((line) => typeof line === 'string')
  ) {
    throw new TypeError('diffLines expects two arrays of strings.');
  }

  if (oldLines.length > MAX_DIFF_LINES || newLines.length > MAX_DIFF_LINES) {
    throw new Error(
      `Text files with more than ${MAX_DIFF_LINES.toLocaleString()} lines are too large to compare line by line.`,
    );
  }

  const oldCount = oldLines.length;
  const newCount = newLines.length;

  if (oldCount === 0 && newCount === 0) {
    return [];
  }

  const columns = newCount + 1;
  const lcs = new Uint16Array((oldCount + 1) * columns);

  for (let i = oldCount - 1; i >= 0; i -= 1) {
    for (let j = newCount - 1; j >= 0; j -= 1) {
      if (oldLines[i] === newLines[j]) {
        lcs[i * columns + j] = lcs[(i + 1) * columns + j + 1] + 1;
      } else {
        lcs[i * columns + j] = Math.max(
          lcs[(i + 1) * columns + j],
          lcs[i * columns + j + 1],
        );
      }
    }
  }

  /** @type {DiffLine[]} */
  const result = [];
  let i = 0;
  let j = 0;

  while (i < oldCount && j < newCount) {
    if (oldLines[i] === newLines[j]) {
      result.push({
        type: 'unchanged',
        text: oldLines[i],
        oldLineNumber: i + 1,
        newLineNumber: j + 1,
      });
      i += 1;
      j += 1;
    } else if (lcs[(i + 1) * columns + j] >= lcs[i * columns + j + 1]) {
      result.push({
        type: 'removed',
        text: oldLines[i],
        oldLineNumber: i + 1,
        newLineNumber: null,
      });
      i += 1;
    } else {
      result.push({
        type: 'added',
        text: newLines[j],
        oldLineNumber: null,
        newLineNumber: j + 1,
      });
      j += 1;
    }
  }

  while (i < oldCount) {
    result.push({
      type: 'removed',
      text: oldLines[i],
      oldLineNumber: i + 1,
      newLineNumber: null,
    });
    i += 1;
  }

  while (j < newCount) {
    result.push({
      type: 'added',
      text: newLines[j],
      oldLineNumber: null,
      newLineNumber: j + 1,
    });
    j += 1;
  }

  return result;
}
