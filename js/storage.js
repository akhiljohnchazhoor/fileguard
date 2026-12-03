/**
 * FileGuard — snapshot persistence.
 *
 * Snapshots are stored as a JSON array in localStorage. No file data ever
 * leaves the browser.
 */

const STORAGE_KEY = 'fileguard_snapshots_v1';
const SNAPSHOT_VERSION = 1;
const SHA256_PATTERN = /^[0-9a-f]{64}$/i;

/**
 * @typedef {Object} SnapshotFile
 * @property {string} path
 * @property {number} size
 * @property {string} sha256
 * @property {number} lastModified
 */

/**
 * @typedef {Object} Snapshot
 * @property {string} id
 * @property {1} version
 * @property {string} name
 * @property {string} createdAt
 * @property {SnapshotFile[]} files
 */

/**
 * @param {unknown} value
 * @returns {value is SnapshotFile}
 */
function isSnapshotFile(value) {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const file = /** @type {SnapshotFile} */ (value);

  return (
    typeof file.path === 'string' &&
    file.path.length > 0 &&
    Number.isFinite(file.size) &&
    file.size >= 0 &&
    typeof file.sha256 === 'string' &&
    SHA256_PATTERN.test(file.sha256) &&
    Number.isFinite(file.lastModified) &&
    file.lastModified >= 0
  );
}

/**
 * Validate a snapshot object loaded from storage.
 *
 * @param {unknown} value
 * @returns {value is Snapshot}
 */
function isSnapshot(value) {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const snapshot = /** @type {Snapshot} */ (value);

  if (
    typeof snapshot.id !== 'string' ||
    snapshot.id.length === 0 ||
    snapshot.version !== SNAPSHOT_VERSION ||
    typeof snapshot.name !== 'string' ||
    snapshot.name.trim().length === 0 ||
    typeof snapshot.createdAt !== 'string' ||
    Number.isNaN(Date.parse(snapshot.createdAt)) ||
    !Array.isArray(snapshot.files)
  ) {
    return false;
  }

  const paths = new Set();

  for (const file of snapshot.files) {
    if (!isSnapshotFile(file) || paths.has(file.path)) {
      return false;
    }

    paths.add(file.path);
  }

  return true;
}

/**
 * Create an id for a new snapshot.
 *
 * @returns {string}
 */
export function createSnapshotId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }

  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  return `snap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Determine whether a storage failure is a quota error.
 *
 * @param {unknown} error
 * @returns {boolean}
 */
function isQuotaError(error) {
  if (!error || typeof error !== 'object') {
    return false;
  }

  const failure = /** @type {{ name?: unknown, code?: unknown }} */ (error);

  return (
    failure.name === 'QuotaExceededError' ||
    failure.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    failure.code === 22 ||
    failure.code === 1014
  );
}

/**
 * Persist the full snapshot list.
 *
 * @param {Snapshot[]} snapshots
 * @returns {void}
 * @throws {Error} With a user-facing message on quota or storage failures.
 */
function writeSnapshots(snapshots) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshots));
  } catch (error) {
    if (isQuotaError(error)) {
      throw new Error('Browser storage is full. Delete a snapshot and try again.');
    }

    throw new Error(
      'Could not save snapshots. Your browser may be blocking local storage.',
    );
  }
}

/**
 * Load all saved snapshots.
 *
 * @returns {Snapshot[]}
 * @throws {Error} With a user-facing message when storage is unavailable or
 *   the saved data is invalid.
 */
export function loadSnapshots() {
  let raw;

  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    throw new Error(
      'Local storage is unavailable. Check your browser settings and try again.',
    );
  }

  if (raw === null) {
    return [];
  }

  let parsed;

  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Saved snapshot data could not be read because it is not valid JSON.');
  }

  if (!Array.isArray(parsed)) {
    throw new Error('Saved snapshot data is not a list of snapshots.');
  }

  if (!parsed.every(isSnapshot)) {
    throw new Error('Saved snapshot data is invalid or from an unsupported version.');
  }

  return parsed;
}

/**
 * Add a snapshot, regenerating its id if it collides with an existing one.
 *
 * @param {Snapshot} snapshot
 * @returns {Snapshot} The snapshot as stored.
 * @throws {Error} When the snapshot is invalid or storage fails.
 */
export function addSnapshot(snapshot) {
  if (!isSnapshot(snapshot)) {
    throw new Error('Cannot save an invalid snapshot.');
  }

  const snapshots = loadSnapshots();
  const existingIds = new Set(snapshots.map((saved) => saved.id));
  let id = snapshot.id;

  while (existingIds.has(id)) {
    id = createSnapshotId();
  }

  const stored = { ...snapshot, id };
  snapshots.push(stored);
  writeSnapshots(snapshots);

  return stored;
}

/**
 * Delete a snapshot by id.
 *
 * @param {string} id
 * @returns {boolean} True when a snapshot was removed.
 * @throws {Error} When storage cannot be read or written.
 */
export function deleteSnapshot(id) {
  const snapshots = loadSnapshots();
  const remaining = snapshots.filter((snapshot) => snapshot.id !== id);

  if (remaining.length === snapshots.length) {
    return false;
  }

  writeSnapshots(remaining);
  return true;
}