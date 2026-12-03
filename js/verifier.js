/**
 * FileGuard — snapshot verification.
 *
 * Compares the files recorded in a snapshot with the files currently selected
 * by the user. Comparison is O(N + M): both sides are indexed by path first.
 */

/**
 * @typedef {import('./storage.js').SnapshotFile} SnapshotFile
 */

/**
 * @typedef {Object} CurrentFile
 * @property {number} size Size of the current file in bytes.
 * @property {string} sha256 Lowercase hex SHA-256 of the current file.
 */

/**
 * @typedef {'unchanged' | 'modified' | 'missing' | 'added'} VerificationStatus
 */

/**
 * @typedef {Object} VerificationEntry
 * @property {string} path Comparable path, with the root folder stripped.
 * @property {VerificationStatus} status
 * @property {number | null} size Current size, or the snapshot size when the
 *   file is missing. Null when neither side has a usable size.
 * @property {string | null} sha256 Current SHA-256, or null when missing.
 * @property {number | null} snapshotSize Size recorded in the snapshot.
 * @property {string | null} snapshotSha256 SHA-256 recorded in the snapshot.
 */

/**
 * @typedef {Object} VerificationSummary
 * @property {number} unchanged
 * @property {number} modified
 * @property {number} missing
 * @property {number} added
 * @property {number} total
 */

/**
 * @typedef {Object} VerificationReport
 * @property {VerificationSummary} summary
 * @property {{
 *   unchanged: VerificationEntry[],
 *   modified: VerificationEntry[],
 *   missing: VerificationEntry[],
 *   added: VerificationEntry[]
 * }} results Results grouped by status and sorted by path.
 */

/**
 * Build one comparison entry.
 *
 * @param {string} path
 * @param {VerificationStatus} status
 * @param {SnapshotFile | null} snapshotFile
 * @param {CurrentFile | null} currentFile
 * @returns {VerificationEntry}
 */
function buildEntry(path, status, snapshotFile, currentFile) {
  return {
    path,
    status,
    size: currentFile ? currentFile.size : snapshotFile ? snapshotFile.size : null,
    sha256: currentFile ? currentFile.sha256 : null,
    snapshotSize: snapshotFile ? snapshotFile.size : null,
    snapshotSha256: snapshotFile ? snapshotFile.sha256 : null,
  };
}

/**
 * @param {VerificationEntry} a
 * @param {VerificationEntry} b
 * @returns {number}
 */
function compareByPath(a, b) {
  return a.path.localeCompare(b.path);
}

/**
 * Compare a snapshot with the current files, matching by path.
 *
 * A file is:
 * - unchanged when both sides exist and their SHA-256 hashes match;
 * - modified when both sides exist but the hashes differ;
 * - missing when it is only in the snapshot;
 * - added when it is only in the current files.
 *
 * @param {{ files: SnapshotFile[] }} snapshot Snapshot to compare against.
 * @param {Map<string, CurrentFile>} currentFiles Current files indexed by path.
 * @returns {VerificationReport} Summary counts and results grouped by status.
 * @throws {TypeError} When the snapshot or current-file map is malformed.
 */
export function verifySnapshot(snapshot, currentFiles) {
  if (!snapshot || !Array.isArray(snapshot.files)) {
    throw new TypeError('verifySnapshot expects a snapshot with a files array.');
  }

  if (!(currentFiles instanceof Map)) {
    throw new TypeError('verifySnapshot expects a Map of current files.');
  }

  const snapshotByPath = new Map();

  for (const file of snapshot.files) {
    snapshotByPath.set(file.path, file);
  }

  /** @type {VerificationReport['results']} */
  const results = {
    unchanged: [],
    modified: [],
    missing: [],
    added: [],
  };

  for (const [path, snapshotFile] of snapshotByPath) {
    const currentFile = currentFiles.get(path);

    if (!currentFile) {
      results.missing.push(buildEntry(path, 'missing', snapshotFile, null));
    } else if (
      currentFile.sha256.toLowerCase() === snapshotFile.sha256.toLowerCase()
    ) {
      results.unchanged.push(buildEntry(path, 'unchanged', snapshotFile, currentFile));
    } else {
      results.modified.push(buildEntry(path, 'modified', snapshotFile, currentFile));
    }
  }

  for (const [path, currentFile] of currentFiles) {
    if (!snapshotByPath.has(path)) {
      results.added.push(buildEntry(path, 'added', null, currentFile));
    }
  }

  for (const entries of Object.values(results)) {
    entries.sort(compareByPath);
  }

  return {
    summary: {
      unchanged: results.unchanged.length,
      modified: results.modified.length,
      missing: results.missing.length,
      added: results.added.length,
      total:
        results.unchanged.length +
        results.modified.length +
        results.missing.length +
        results.added.length,
    },
    results,
  };
}
