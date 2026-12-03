/**
 * FileGuard — snapshot persistence.
 *
 * Snapshots are stored as a JSON array in localStorage. No file data ever
 * leaves the browser.
 */

const STORAGE_KEY = 'fileguard_snapshots_v1';
const SNAPSHOT_VERSION = 1;
const SHA256_PATTERN = /^[0-9a-f]{64}$/i;
const MAX_SNAPSHOT_NAME_LENGTH = 120;
const MAX_FILE_PATH_LENGTH = 1024;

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
 * Make an imported snapshot name unique against the saved snapshots.
 *
 * Appends " (2)", " (3)", and so on, keeping the result within the name
 * length limit.
 *
 * @param {string} name Already trimmed and validated name.
 * @param {Set<string>} existingNames Names of currently saved snapshots.
 * @returns {string}
 */
function uniqueSnapshotName(name, existingNames) {
  if (!existingNames.has(name)) {
    return name;
  }

  for (let index = 2; ; index += 1) {
    const suffix = ` (${index})`;
    const base = name.slice(
      0,
      Math.max(0, MAX_SNAPSHOT_NAME_LENGTH - suffix.length),
    );
    const candidate = `${base}${suffix}`;

    if (!existingNames.has(candidate)) {
      return candidate;
    }
  }
}

/**
 * Parse and validate a snapshot imported from a JSON file.
 *
 * The snapshot must be a version 1 object with a non-empty `name`, a valid
 * `createdAt` date and a `files` array. Every file needs a relative `path`
 * that is unique within the snapshot, a non-negative integer `size` and a
 * 64-character hex `sha256`. The imported `id` is ignored and a new id is
 * always generated. A name that already exists gets a numbered suffix.
 *
 * @param {string} text Raw contents of the chosen JSON file.
 * @returns {Snapshot} A valid snapshot, ready for {@link addSnapshot}.
 * @throws {Error} With a user-facing message when the JSON or structure is
 *   invalid.
 */
export function parseSnapshotJson(text) {
  let parsed;

  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('That file does not contain a snapshot object.');
  }

  const candidate = /** @type {Record<string, unknown>} */ (parsed);

  if (candidate.version !== SNAPSHOT_VERSION) {
    throw new Error('That snapshot uses an unsupported version. Only version 1 is supported.');
  }

  if (typeof candidate.name !== 'string' || candidate.name.trim().length === 0) {
    throw new Error('That snapshot is missing a name.');
  }

  const trimmedName = candidate.name.trim();

  if (trimmedName.length > MAX_SNAPSHOT_NAME_LENGTH) {
    throw new Error(
      `That snapshot name is too long. Use ${MAX_SNAPSHOT_NAME_LENGTH} characters or fewer.`,
    );
  }

  if (
    typeof candidate.createdAt !== 'string' ||
    Number.isNaN(Date.parse(candidate.createdAt))
  ) {
    throw new Error('That snapshot is missing a valid creation date.');
  }

  if (!Array.isArray(candidate.files)) {
    throw new Error('That snapshot is missing a files list.');
  }

  const paths = new Set();
  /** @type {SnapshotFile[]} */
  const files = [];

  for (const [index, value] of candidate.files.entries()) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error(`File ${index + 1} in that snapshot is not a valid object.`);
    }

    const file = /** @type {Record<string, unknown>} */ (value);

    if (typeof file.path !== 'string' || file.path.trim().length === 0) {
      throw new Error(`File ${index + 1} in that snapshot is missing a path.`);
    }

    if (file.path.length > MAX_FILE_PATH_LENGTH) {
      throw new Error(
        `File ${index + 1} in that snapshot has a path longer than ${MAX_FILE_PATH_LENGTH} characters.`,
      );
    }

    if (file.path.startsWith('/')) {
      throw new Error(
        `"${file.path}" in that snapshot must be a relative path that does not start with "/".`,
      );
    }

    if (file.path.split('/').includes('..')) {
      throw new Error(
        `"${file.path}" in that snapshot must not contain ".." path segments.`,
      );
    }

    if (
      typeof file.size !== 'number' ||
      !Number.isInteger(file.size) ||
      file.size < 0
    ) {
      throw new Error(
        `"${file.path}" in that snapshot has an invalid size. Use a non-negative whole number of bytes.`,
      );
    }

    if (typeof file.sha256 !== 'string' || !SHA256_PATTERN.test(file.sha256)) {
      throw new Error(`"${file.path}" in that snapshot does not have a valid SHA-256 hash.`);
    }

    if (paths.has(file.path)) {
      throw new Error(`"${file.path}" appears more than once in that snapshot.`);
    }

    paths.add(file.path);
    files.push({
      path: file.path,
      size: file.size,
      sha256: file.sha256.toLowerCase(),
      lastModified:
        typeof file.lastModified === 'number' &&
        Number.isFinite(file.lastModified) &&
        file.lastModified >= 0
          ? file.lastModified
          : 0,
    });
  }

  const existingNames = new Set(
    loadSnapshots().map((snapshot) => snapshot.name),
  );

  return {
    id: createSnapshotId(),
    version: SNAPSHOT_VERSION,
    name: uniqueSnapshotName(trimmedName, existingNames),
    createdAt: candidate.createdAt,
    files,
  };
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