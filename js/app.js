/**
 * FileGuard — application UI.
 *
 * Handles view navigation, snapshot creation (file selection, sequential
 * hashing and saving) and the saved snapshot list. Verification, import/
 * export and text diffing are not implemented yet.
 */

import { hashFile } from './hasher.js';
import {
  addSnapshot,
  createSnapshotId,
  deleteSnapshot,
  loadSnapshots,
} from './storage.js';

const DEFAULT_VIEW = 'create-snapshot';
const LARGE_FILE_BYTES = 500 * 1024 * 1024;

/**
 * @typedef {Object} SelectedFile
 * @property {string} path
 * @property {File} file
 * @property {string | null} sha256
 * @property {'queued' | 'hashing' | 'done' | 'error'} status
 * @property {string | null} error
 */

/**
 * @typedef {Object} PickedFile
 * @property {File} file
 * @property {string} path
 */

/* Navigation */
const panels = document.querySelectorAll('[data-view-panel]');
const links = document.querySelectorAll('[data-view-link]');
const viewIds = new Set(Array.from(panels, (panel) => panel.id));

/** @type {string | null} */
let activeView = null;

/* Create Snapshot view */
const snapshotNameInput = document.getElementById('snapshot-name');
const saveButton = document.getElementById('save-snapshot');
const saveHint = document.getElementById('save-hint');
const dropzone = document.getElementById('dropzone');
const fileInput = /** @type {HTMLInputElement} */ (document.getElementById('file-input'));
const folderInput = /** @type {HTMLInputElement} */ (document.getElementById('folder-input'));
const chooseFilesButton = document.getElementById('choose-files');
const chooseFolderButton = document.getElementById('choose-folder');
const clearFilesButton = document.getElementById('clear-files');
const fileSummary = document.getElementById('file-summary');
const filesEmpty = document.getElementById('files-empty');
const fileTableWrap = document.getElementById('file-table-wrap');
const fileTableBody = document.getElementById('file-table-body');
const createStatus = document.getElementById('create-status');
const hashProgress = document.getElementById('hash-progress');
const progressBar = /** @type {HTMLProgressElement} */ (document.getElementById('progress-bar'));
const progressLabel = document.getElementById('progress-label');
const progressCount = document.getElementById('progress-count');

/* Saved Snapshots view */
const savedSnapshotsTitle = document.getElementById('saved-snapshots-title');
const savedCount = document.getElementById('saved-count');
const savedEmpty = document.getElementById('saved-empty');
const savedStatus = document.getElementById('saved-status');
const snapshotList = document.getElementById('snapshot-list');

/** @type {SelectedFile[]} */
let selectedFiles = [];
let isHashing = false;
let dragDepth = 0;

const savedDateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/**
 * Find a view panel by its id.
 *
 * @param {string} viewId
 * @returns {HTMLElement | null}
 */
function findPanel(viewId) {
  for (const panel of panels) {
    if (panel.id === viewId) {
      return panel;
    }
  }

  return null;
}

/**
 * Show one view and update the navigation state.
 *
 * @param {string} viewId Id of the panel to display.
 * @param {{ focusHeading?: boolean }} [options] Move focus to the view heading
 *   when true (used after in-app navigation, not on first load).
 * @returns {void}
 */
function showView(viewId, { focusHeading = false } = {}) {
  const panel = findPanel(viewId);

  if (!panel) {
    return;
  }

  const isNewView = viewId !== activeView;

  if (isNewView) {
    for (const candidate of panels) {
      const isActive = candidate === panel;
      candidate.hidden = !isActive;
      candidate.classList.toggle('is-active', isActive);
    }

    for (const link of links) {
      const isActive = link.dataset.viewLink === viewId;
      link.classList.toggle('is-active', isActive);

      if (isActive) {
        link.setAttribute('aria-current', 'page');
      } else {
        link.removeAttribute('aria-current');
      }
    }

    activeView = viewId;

    if (viewId === 'saved-snapshots') {
      renderSavedSnapshots();
    }
  }

  const heading = panel.querySelector('h2');

  if (!heading) {
    return;
  }

  if (isNewView) {
    document.title = `${heading.textContent.trim()} · FileGuard`;
  }

  if (focusHeading) {
    heading.focus();
  }
}

/**
 * Resolve the current URL hash to a known view id.
 *
 * @returns {string} A valid view id, falling back to the default view.
 */
function viewIdFromHash() {
  const fromHash = window.location.hash.replace(/^#/, '');
  return viewIds.has(fromHash) ? fromHash : DEFAULT_VIEW;
}

/**
 * Switch to the view named in the URL hash.
 *
 * @param {{ focusHeading?: boolean }} [options]
 * @returns {void}
 */
function syncFromHash({ focusHeading = true } = {}) {
  showView(viewIdFromHash(), { focusHeading });
}

/* Shared formatting and status helpers */

/**
 * Format a byte count for display.
 *
 * @param {number} bytes
 * @returns {string}
 */
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return '—';
  }

  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  const digits = unitIndex === 0 || value >= 10 ? 0 : 1;
  return `${value.toFixed(digits)} ${units[unitIndex]}`;
}

/**
 * @param {number} count
 * @returns {string}
 */
function formatFileCount(count) {
  return `${count} ${count === 1 ? 'file' : 'files'}`;
}

/**
 * Set or clear a live status message.
 *
 * @param {HTMLElement} element
 * @param {string} message
 * @param {'success' | 'warning' | 'error' | ''} [tone]
 * @returns {void}
 */
function setStatus(element, message, tone = '') {
  element.textContent = message;

  if (tone) {
    element.dataset.tone = tone;
  } else {
    delete element.dataset.tone;
  }
}

/**
 * Format a snapshot creation date.
 *
 * @param {string} createdAt
 * @returns {string}
 */
function formatSavedDate(createdAt) {
  return savedDateFormatter.format(new Date(createdAt));
}

/* File paths */

/**
 * @param {string} path
 * @returns {string}
 */
function normalizePath(path) {
  return path.split('/').filter(Boolean).join('/');
}

/**
 * Remove the root folder name from a relative path.
 *
 * @param {string} path
 * @returns {string}
 */
function stripRootFolder(path) {
  const segments = path.split('/').filter(Boolean);

  if (segments.length > 1) {
    segments.shift();
  }

  return segments.join('/');
}

/**
 * Get the comparable path for a file chosen through an <input type="file">.
 * Folder inputs expose `webkitRelativePath`; its root folder is stripped.
 *
 * @param {File} file
 * @returns {string}
 */
function pathForPickerFile(file) {
  const relativePath = typeof file.webkitRelativePath === 'string'
    ? file.webkitRelativePath
    : '';

  return relativePath ? stripRootFolder(relativePath) : file.name;
}

/* Create Snapshot — selection and hashing */

/**
 * Add files to the current selection and start hashing them.
 *
 * @param {PickedFile[]} entries
 * @returns {void}
 */
function addFileEntries(entries) {
  if (isHashing) {
    setStatus(createStatus, 'Wait for hashing to finish before adding more files.', 'warning');
    return;
  }

  if (entries.length === 0) {
    setStatus(createStatus, 'No files were found in that selection.', 'warning');
    return;
  }

  const existingPaths = new Set(selectedFiles.map((item) => item.path));
  let added = 0;
  let skipped = 0;
  let large = 0;

  for (const entry of entries) {
    const path = normalizePath(entry.path) || entry.file.name;

    if (existingPaths.has(path)) {
      skipped += 1;
      continue;
    }

    existingPaths.add(path);
    selectedFiles.push({
      path,
      file: entry.file,
      sha256: null,
      status: 'queued',
      error: null,
    });
    added += 1;

    if (entry.file.size >= LARGE_FILE_BYTES) {
      large += 1;
    }
  }

  renderSelectedFiles();

  if (added === 0) {
    setStatus(
      createStatus,
      `Skipped ${formatFileCount(skipped)} because those paths are already selected.`,
      'warning',
    );
    return;
  }

  const notes = [];

  if (skipped > 0) {
    notes.push(`${formatFileCount(skipped)} skipped because the path is already selected.`);
  }

  if (large > 0) {
    notes.push(`${formatFileCount(large)} over 500 MB — hashing may take a while.`);
  }

  setStatus(createStatus, notes.join(' '), notes.length > 0 ? 'warning' : '');

  void runHashQueue().catch((error) => {
    isHashing = false;
    resetProgress();

    for (const item of selectedFiles) {
      if (item.status === 'hashing' || item.status === 'queued') {
        item.status = 'error';
        item.error = 'Hashing stopped unexpectedly.';
      }
    }

    setStatus(
      createStatus,
      error instanceof Error ? error.message : 'Hashing stopped unexpectedly.',
      'error',
    );
    renderSelectedFiles();
  });
}

/**
 * Hash queued files one at a time, updating progress after each file.
 *
 * @returns {Promise<void>}
 */
async function runHashQueue() {
  if (isHashing) {
    return;
  }

  const queue = selectedFiles.filter((item) => item.status === 'queued');

  if (queue.length === 0) {
    return;
  }

  isHashing = true;
  updateCreateControls();
  renderFileRows();
  hashProgress.hidden = false;
  progressBar.value = 0;
  progressBar.textContent = '0%';
  progressLabel.textContent = 'Hashing files…';
  progressCount.textContent = `0 of ${queue.length}`;

  if (createStatus.textContent.length === 0) {
    setStatus(createStatus, `Hashing ${formatFileCount(queue.length)}…`);
  }

  let completed = 0;

  for (const item of queue) {
    item.status = 'hashing';
    progressLabel.textContent = `Hashing ${item.path}`;
    progressCount.textContent = `${completed} of ${queue.length}`;
    renderFileRows();

    try {
      item.sha256 = await hashFile(item.file);
      item.status = 'done';
    } catch (error) {
      item.status = 'error';
      item.error = error instanceof Error ? error.message : 'Could not read this file.';
    }

    completed += 1;
    const percent = Math.round((completed / queue.length) * 100);
    progressBar.value = percent;
    progressBar.textContent = `${percent}%`;
    progressCount.textContent = `${completed} of ${queue.length}`;
    renderFileRows();
  }

  isHashing = false;
  resetProgress();

  const failed = queue.filter((item) => item.status === 'error').length;
  const hashed = queue.length - failed;

  if (failed > 0) {
    setStatus(
      createStatus,
      `Hashed ${formatFileCount(hashed)}. ${formatFileCount(failed)} could not be hashed and will not be saved.`,
      'error',
    );
  } else {
    setStatus(createStatus, `Hashed ${formatFileCount(hashed)}.`, 'success');
  }

  renderSelectedFiles();
}

/**
 * Reset the progress display.
 *
 * @returns {void}
 */
function resetProgress() {
  hashProgress.hidden = true;
  progressBar.value = 0;
  progressBar.textContent = '0%';
  progressLabel.textContent = 'Hashing files…';
  progressCount.textContent = '';
}

/**
 * Render the selected-file summary, rows and controls.
 *
 * @returns {void}
 */
function renderSelectedFiles() {
  updateFileSummary();
  renderFileRows();
  updateCreateControls();
}

/**
 * @returns {void}
 */
function updateFileSummary() {
  const totalBytes = selectedFiles.reduce((total, item) => total + item.file.size, 0);
  const hasFiles = selectedFiles.length > 0;

  fileSummary.textContent = hasFiles
    ? `${formatFileCount(selectedFiles.length)} · ${formatBytes(totalBytes)}`
    : 'No files selected';

  filesEmpty.hidden = hasFiles;
  fileTableWrap.hidden = !hasFiles;
  clearFilesButton.hidden = !hasFiles;
}

/**
 * Build the selected-file table using safe DOM APIs.
 *
 * @returns {void}
 */
function renderFileRows() {
  const fragment = document.createDocumentFragment();

  for (const item of selectedFiles) {
    const row = document.createElement('tr');
    const pathCell = document.createElement('td');
    const sizeCell = document.createElement('td');
    const hashCell = document.createElement('td');

    row.classList.toggle('is-error', item.status === 'error');
    pathCell.className = 'file-path';
    pathCell.textContent = item.path;
    sizeCell.className = 'file-size';
    sizeCell.textContent = formatBytes(item.file.size);
    sizeCell.title = `${item.file.size.toLocaleString()} bytes`;
    hashCell.className = 'file-hash';

    if (item.status === 'done' && item.sha256) {
      hashCell.textContent = item.sha256;
    } else if (item.status === 'hashing') {
      hashCell.textContent = 'Hashing…';
    } else if (item.status === 'error') {
      hashCell.textContent = item.error ?? 'Could not read this file.';
      hashCell.classList.add('is-error');
    } else {
      hashCell.textContent = 'Waiting…';
    }

    row.append(pathCell, sizeCell, hashCell);
    fragment.append(row);
  }

  fileTableBody.replaceChildren(fragment);
}

/**
 * Enable or disable controls based on name, file state and hashing progress.
 *
 * @returns {void}
 */
function updateCreateControls() {
  const ready = selectedFiles.filter((item) => item.status === 'done').length;
  const failed = selectedFiles.filter((item) => item.status === 'error').length;
  const pending = selectedFiles.some(
    (item) => item.status === 'queued' || item.status === 'hashing',
  );
  const name = snapshotNameInput.value.trim();

  chooseFilesButton.disabled = isHashing;
  chooseFolderButton.disabled = isHashing;
  clearFilesButton.disabled = isHashing;
  saveButton.disabled = isHashing || pending || ready === 0 || name.length === 0;
  dropzone.classList.toggle('is-busy', isHashing);
  fileTableWrap.setAttribute('aria-busy', String(isHashing));

  if (isHashing) {
    saveHint.textContent = 'Hashing files…';
  } else if (selectedFiles.length === 0) {
    saveHint.textContent = 'Add files and name the snapshot to save it.';
  } else if (ready === 0) {
    saveHint.textContent = 'No files are ready to save.';
  } else if (name.length === 0) {
    saveHint.textContent = 'Name the snapshot to enable saving.';
  } else {
    const parts = [`${formatFileCount(ready)} ready to save.`];

    if (failed > 0) {
      parts.push(`${formatFileCount(failed)} failed and will be left out.`);
    }

    saveHint.textContent = parts.join(' ');
  }
}

/**
 * Read files from a file or folder picker and reset the input.
 *
 * @param {HTMLInputElement} input
 * @returns {void}
 */
function handleFileInput(input) {
  const picked = input.files
    ? Array.from(input.files, (file) => ({ file, path: pathForPickerFile(file) }))
    : [];

  input.value = '';
  addFileEntries(picked);
}

/**
 * Confirm that a drag event carries files.
 *
 * @param {DragEvent} event
 * @returns {boolean}
 */
function hasDraggedFiles(event) {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files');
}

/**
 * Read every entry in a directory reader. Browsers return results in batches.
 *
 * @param {FileSystemDirectoryReader} reader
 * @returns {Promise<FileSystemEntry[]>}
 */
function readDirectoryEntries(reader) {
  return new Promise((resolve, reject) => {
    const allEntries = [];

    const readBatch = () => {
      reader.readEntries(
        (batch) => {
          if (batch.length === 0) {
            resolve(allEntries);
            return;
          }

          allEntries.push(...batch);
          readBatch();
        },
        reject,
      );
    };

    readBatch();
  });
}

/**
 * Recursively collect files from a dropped file-system entry.
 *
 * @param {FileSystemEntry} entry
 * @param {string} path Full path including the dropped root folder.
 * @param {PickedFile[]} output
 * @returns {Promise<void>}
 */
async function collectEntry(entry, path, output) {
  if (entry.isFile) {
    const file = await new Promise((resolve, reject) => {
      /** @type {FileSystemFileEntry} */ (entry).file(resolve, reject);
    });

    output.push({ file, path: normalizePath(path) });
    return;
  }

  if (entry.isDirectory) {
    const reader = /** @type {FileSystemDirectoryEntry} */ (entry).createReader();
    const children = await readDirectoryEntries(reader);

    for (const child of children) {
      await collectEntry(child, `${path}/${child.name}`, output);
    }
  }
}

/**
 * Read dropped files and folders, stripping the root folder from paths.
 *
 * @param {DataTransfer} dataTransfer
 * @returns {Promise<PickedFile[]>}
 */
async function readDroppedItems(dataTransfer) {
  const entries = [];

  for (const item of Array.from(dataTransfer.items ?? [])) {
    if (item.kind !== 'file') {
      continue;
    }

    const entry = typeof item.webkitGetAsEntry === 'function'
      ? item.webkitGetAsEntry()
      : null;

    if (entry) {
      entries.push(entry);
    }
  }

  if (entries.length === 0) {
    return Array.from(dataTransfer.files ?? [], (file) => ({
      file,
      path: file.name,
    }));
  }

  const collected = [];

  for (const entry of entries) {
    if (entry.isDirectory) {
      const nested = [];
      await collectEntry(entry, entry.name, nested);

      for (const item of nested) {
        collected.push({
          file: item.file,
          path: stripRootFolder(item.path),
        });
      }
    } else {
      await collectEntry(entry, entry.name, collected);
    }
  }

  return collected;
}

/**
 * Handle a drop on the dropzone.
 *
 * @param {DataTransfer} dataTransfer
 * @returns {Promise<void>}
 */
async function handleDrop(dataTransfer) {
  if (isHashing) {
    setStatus(createStatus, 'Wait for hashing to finish before adding more files.', 'warning');
    return;
  }

  setStatus(createStatus, 'Reading dropped items…');

  try {
    const entries = await readDroppedItems(dataTransfer);
    addFileEntries(entries);
  } catch (error) {
    setStatus(
      createStatus,
      `Could not read the dropped items: ${error instanceof Error ? error.message : 'Unknown error.'}`,
      'error',
    );
  }
}

/**
 * Validate the current selection and save it.
 *
 * @returns {void}
 */
function saveCurrentSnapshot() {
  const name = snapshotNameInput.value.trim();
  const files = selectedFiles.filter(
    (item) => item.status === 'done' && item.sha256 !== null,
  );
  const pending = selectedFiles.some(
    (item) => item.status === 'queued' || item.status === 'hashing',
  );

  if (isHashing || pending) {
    setStatus(createStatus, 'Wait for hashing to finish before saving.', 'warning');
    return;
  }

  if (name.length === 0) {
    setStatus(createStatus, 'Give the snapshot a name before saving.', 'error');
    snapshotNameInput.focus();
    return;
  }

  if (files.length === 0) {
    setStatus(
      createStatus,
      'Add at least one file that has been hashed successfully.',
      'error',
    );
    return;
  }

  const failedCount = selectedFiles.length - files.length;
  const snapshot = {
    id: createSnapshotId(),
    version: 1,
    name,
    createdAt: new Date().toISOString(),
    files: files
      .map((item) => ({
        path: item.path,
        size: item.file.size,
        sha256: item.sha256,
        lastModified: item.file.lastModified,
      }))
      .sort((a, b) => a.path.localeCompare(b.path)),
  };

  try {
    addSnapshot(snapshot);
  } catch (error) {
    setStatus(
      createStatus,
      error instanceof Error ? error.message : 'Could not save the snapshot.',
      'error',
    );
    return;
  }

  snapshotNameInput.value = '';
  selectedFiles = [];
  resetProgress();
  renderSelectedFiles();
  renderSavedSnapshots();
  snapshotNameInput.focus();

  const savedMessage = failedCount > 0
    ? `Saved "${name}" with ${formatFileCount(files.length)}. ${formatFileCount(failedCount)} failed and were left out.`
    : `Saved "${name}" with ${formatFileCount(files.length)}. Find it in Saved Snapshots.`;

  setStatus(createStatus, savedMessage, failedCount > 0 ? 'warning' : 'success');
}

/* Saved Snapshots */

/**
 * Build one saved snapshot list item.
 *
 * @param {import('./storage.js').Snapshot} snapshot
 * @returns {HTMLLIElement}
 */
function buildSnapshotItem(snapshot) {
  const item = document.createElement('li');
  const info = document.createElement('div');
  const name = document.createElement('h4');
  const meta = document.createElement('p');
  const time = document.createElement('time');
  const deleteButton = document.createElement('button');
  const totalBytes = snapshot.files.reduce((total, file) => total + file.size, 0);

  item.className = 'snapshot-item';
  info.className = 'snapshot-info';
  name.className = 'snapshot-name';
  name.textContent = snapshot.name;
  meta.className = 'snapshot-meta';
  time.dateTime = snapshot.createdAt;
  time.textContent = formatSavedDate(snapshot.createdAt);

  meta.append(
    document.createTextNode(
      `${formatFileCount(snapshot.files.length)} · ${formatBytes(totalBytes)} · `,
    ),
    time,
  );

  deleteButton.className = 'button button-danger';
  deleteButton.type = 'button';
  deleteButton.dataset.snapshotId = snapshot.id;
  deleteButton.setAttribute('aria-label', `Delete snapshot ${snapshot.name}`);
  deleteButton.textContent = 'Delete';

  info.append(name, meta);
  item.append(info, deleteButton);

  return item;
}

/**
 * Refresh the Saved Snapshots list from localStorage.
 *
 * @returns {void}
 */
function renderSavedSnapshots() {
  let snapshots;

  try {
    snapshots = loadSnapshots();
  } catch (error) {
    savedCount.textContent = '';
    snapshotList.hidden = true;
    savedEmpty.hidden = true;
    setStatus(
      savedStatus,
      error instanceof Error ? error.message : 'Could not load saved snapshots.',
      'error',
    );
    return;
  }

  if (savedStatus.dataset.tone === 'error') {
    setStatus(savedStatus, '');
  }

  const sorted = [...snapshots].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );

  savedCount.textContent = sorted.length === 0
    ? ''
    : `${sorted.length} ${sorted.length === 1 ? 'snapshot' : 'snapshots'}`;
  savedEmpty.hidden = sorted.length !== 0;
  snapshotList.hidden = sorted.length === 0;
  snapshotList.replaceChildren();

  if (sorted.length === 0) {
    return;
  }

  const fragment = document.createDocumentFragment();

  for (const snapshot of sorted) {
    fragment.append(buildSnapshotItem(snapshot));
  }

  snapshotList.append(fragment);
}

/* Event wiring */

fileInput.addEventListener('change', () => {
  handleFileInput(fileInput);
});

folderInput.addEventListener('change', () => {
  handleFileInput(folderInput);
});

chooseFilesButton.addEventListener('click', () => {
  if (!isHashing) {
    fileInput.click();
  }
});

chooseFolderButton.addEventListener('click', () => {
  if (!isHashing) {
    folderInput.click();
  }
});

clearFilesButton.addEventListener('click', () => {
  if (isHashing) {
    return;
  }

  selectedFiles = [];
  resetProgress();
  setStatus(createStatus, '');
  renderSelectedFiles();
});

snapshotNameInput.addEventListener('input', () => {
  updateCreateControls();
});

snapshotNameInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !saveButton.disabled) {
    event.preventDefault();
    saveCurrentSnapshot();
  }
});

saveButton.addEventListener('click', () => {
  saveCurrentSnapshot();
});

dropzone.addEventListener('dragenter', (event) => {
  if (!hasDraggedFiles(event)) {
    return;
  }

  event.preventDefault();
  dragDepth += 1;

  if (!isHashing) {
    dropzone.classList.add('is-dragover');
  }
});

dropzone.addEventListener('dragover', (event) => {
  if (!hasDraggedFiles(event)) {
    return;
  }

  event.preventDefault();

  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = isHashing ? 'none' : 'copy';
  }
});

dropzone.addEventListener('dragleave', (event) => {
  if (!hasDraggedFiles(event)) {
    return;
  }

  dragDepth = Math.max(0, dragDepth - 1);

  if (dragDepth === 0) {
    dropzone.classList.remove('is-dragover');
  }
});

dropzone.addEventListener('drop', (event) => {
  event.preventDefault();
  dragDepth = 0;
  dropzone.classList.remove('is-dragover');

  if (event.dataTransfer) {
    void handleDrop(event.dataTransfer);
  }
});

window.addEventListener('dragover', (event) => {
  if (hasDraggedFiles(event)) {
    event.preventDefault();
  }
});

window.addEventListener('drop', (event) => {
  if (hasDraggedFiles(event)) {
    event.preventDefault();
    dragDepth = 0;
    dropzone.classList.remove('is-dragover');
  }
});

window.addEventListener('dragend', () => {
  dragDepth = 0;
  dropzone.classList.remove('is-dragover');
});

snapshotList.addEventListener('click', (event) => {
  if (!(event.target instanceof Element)) {
    return;
  }

  const button = event.target.closest('button[data-snapshot-id]');

  if (!button) {
    return;
  }

  const id = button.getAttribute('data-snapshot-id');

  if (!id) {
    return;
  }

  let snapshots;

  try {
    snapshots = loadSnapshots();
  } catch (error) {
    setStatus(
      savedStatus,
      error instanceof Error ? error.message : 'Could not load saved snapshots.',
      'error',
    );
    return;
  }

  const snapshot = snapshots.find((saved) => saved.id === id);

  if (!snapshot) {
    setStatus(savedStatus, 'That snapshot could not be found. Refreshing the list.', 'warning');
    renderSavedSnapshots();
    return;
  }

  if (!window.confirm(`Delete snapshot "${snapshot.name}"? This cannot be undone.`)) {
    return;
  }

  try {
    const removed = deleteSnapshot(id);

    if (!removed) {
      throw new Error('That snapshot could not be found.');
    }

    renderSavedSnapshots();
    setStatus(savedStatus, `Deleted "${snapshot.name}".`, 'success');
    savedSnapshotsTitle.focus();
  } catch (error) {
    setStatus(
      savedStatus,
      error instanceof Error ? error.message : 'Could not delete the snapshot.',
      'error',
    );
  }
});

window.addEventListener('hashchange', () => {
  syncFromHash();
});

syncFromHash({ focusHeading: false });
