/**
 * FileGuard — application UI.
 *
 * Handles view navigation, snapshot creation (file selection, sequential
 * hashing and saving), snapshot verification and report export, saved
 * snapshots (including JSON import/export), and text file diffing.
 */

import { MAX_DIFF_LINES, diffLines } from './diff.js';
import { hashFile } from './hasher.js';
import {
  addSnapshot,
  createSnapshotId,
  deleteSnapshot,
  loadSnapshots,
  parseSnapshotJson,
} from './storage.js';
import { verifySnapshot } from './verifier.js';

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

/**
 * @typedef {Object} VerifyFile
 * @property {File} file
 * @property {string} path
 * @property {string | null} sha256
 * @property {'queued' | 'hashing' | 'done' | 'error'} status
 * @property {string | null} error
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
const createExportJsonButton = /** @type {HTMLButtonElement} */ (
  document.getElementById('create-export-json')
);
const createExportMarkdownButton = /** @type {HTMLButtonElement} */ (
  document.getElementById('create-export-markdown')
);

/* Saved Snapshots view */
const savedSnapshotsTitle = document.getElementById('saved-snapshots-title');
const savedCount = document.getElementById('saved-count');
const savedEmpty = document.getElementById('saved-empty');
const savedStatus = document.getElementById('saved-status');
const savedTableWrap = document.getElementById('saved-table-wrap');
const snapshotList = document.getElementById('snapshot-list');
const importSnapshotButton = document.getElementById('import-snapshot');
const importSnapshotInput = /** @type {HTMLInputElement} */ (
  document.getElementById('import-snapshot-input')
);

/* Verify Files view */
const verifySnapshotSelect = /** @type {HTMLSelectElement} */ (
  document.getElementById('verify-snapshot')
);
const verifySnapshotHint = document.getElementById('verify-snapshot-hint');
const verifyDropzone = document.getElementById('verify-dropzone');
const verifyFileInput = /** @type {HTMLInputElement} */ (
  document.getElementById('verify-file-input')
);
const verifyFolderInput = /** @type {HTMLInputElement} */ (
  document.getElementById('verify-folder-input')
);
const verifyChooseFilesButton = document.getElementById('verify-choose-files');
const verifyChooseFolderButton = document.getElementById('verify-choose-folder');
const verifyClearButton = document.getElementById('verify-clear-files');
const verifyFileSummary = document.getElementById('verify-file-summary');
const verifyFilesEmpty = document.getElementById('verify-files-empty');
const verifyStatus = document.getElementById('verify-status');
const verifyProgress = document.getElementById('verify-progress');
const verifyProgressBar = /** @type {HTMLProgressElement} */ (
  document.getElementById('verify-progress-bar')
);
const verifyProgressLabel = document.getElementById('verify-progress-label');
const verifyProgressCount = document.getElementById('verify-progress-count');
const verifyButton = /** @type {HTMLButtonElement} */ (
  document.getElementById('verify-button')
);
const verifyHint = document.getElementById('verify-hint');
const verifyPlaceholder = document.getElementById('verify-placeholder');
const verifyResults = document.getElementById('verify-results');
const verifyResultsTitle = document.getElementById('verify-results-title');
const verifyResultsMeta = document.getElementById('verify-results-meta');
const verifySearchInput = /** @type {HTMLInputElement} */ (
  document.getElementById('verify-search')
);
const verifyFilterPills = Array.from(document.querySelectorAll('[data-status-filter]'));
const verifyResetFiltersButton = /** @type {HTMLButtonElement} */ (
  document.getElementById('verify-reset-filters')
);
const verifyFilterCount = document.getElementById('verify-filter-count');
const verifyFilterEmpty = document.getElementById('verify-filter-empty');
const verifyTableWrap = document.getElementById('verify-table-wrap');
const verifyReportActions = document.getElementById('verify-report-actions');
const verifyExportJsonButton = /** @type {HTMLButtonElement} */ (
  document.getElementById('verify-export-json')
);
const verifyExportMarkdownButton = /** @type {HTMLButtonElement} */ (
  document.getElementById('verify-export-markdown')
);
const verifyResultsBody = document.getElementById('verify-results-body');
const summaryUnchanged = document.getElementById('summary-unchanged');
const summaryModified = document.getElementById('summary-modified');
const summaryMissing = document.getElementById('summary-missing');
const summaryAdded = document.getElementById('summary-added');

/* Text File Diff view */
const diffOldDropzone = document.getElementById('diff-old-dropzone');
const diffNewDropzone = document.getElementById('diff-new-dropzone');
const diffOldInput = /** @type {HTMLInputElement} */ (
  document.getElementById('diff-old-input')
);
const diffNewInput = /** @type {HTMLInputElement} */ (
  document.getElementById('diff-new-input')
);
const diffOldChooseButton = /** @type {HTMLButtonElement} */ (
  document.getElementById('diff-old-choose')
);
const diffNewChooseButton = /** @type {HTMLButtonElement} */ (
  document.getElementById('diff-new-choose')
);
const diffOldFileLabel = document.getElementById('diff-old-file');
const diffNewFileLabel = document.getElementById('diff-new-file');
const diffCompareButton = /** @type {HTMLButtonElement} */ (
  document.getElementById('diff-compare')
);
const diffHint = document.getElementById('diff-hint');
const diffOutputTitle = document.getElementById('diff-output-title');
const diffStatus = document.getElementById('diff-status');
const diffSummary = document.getElementById('diff-summary');
const diffPlaceholder = document.getElementById('diff-placeholder');
const diffViewer = document.getElementById('diff-viewer');

/** @type {SelectedFile[]} */
let selectedFiles = [];
let isHashing = false;
let dragDepth = 0;

/** @type {Map<string, VerifyFile>} */
const verifyFiles = new Map();
let isVerifyHashing = false;
let verifyDragDepth = 0;

/** @type {import('./verifier.js').VerificationReport | null} */
let currentVerificationReport = null;
/** @type {import('./storage.js').Snapshot | null} */
let currentVerificationSnapshot = null;
let verifySearchQuery = '';
/** @type {'all' | 'unchanged' | 'modified' | 'missing' | 'added'} */
let verifyStatusFilter = 'all';

/** @type {File | null} */
let diffOldFile = null;
/** @type {File | null} */
let diffNewFile = null;
let isDiffComparing = false;
/** @type {Array<() => void>} */
const diffDropzoneResetters = [];

const savedDateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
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

    if (viewId === 'verify-files') {
      renderVerifySnapshotOptions();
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
  const canExport = !isHashing && !pending && ready > 0;
  if (createExportJsonButton) {
    createExportJsonButton.disabled = !canExport;
  }
  if (createExportMarkdownButton) {
    createExportMarkdownButton.disabled = !canExport;
  }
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

/* Create Snapshot preview exports */

/**
 * Build a snapshot-shaped object from the currently hashed selection.
 *
 * @returns {import('./storage.js').Snapshot}
 */
function buildCreatePreviewSnapshot() {
  const files = selectedFiles
    .filter((item) => item.status === 'done' && item.sha256 !== null)
    .map((item) => ({
      path: item.path,
      size: item.file.size,
      sha256: /** @type {string} */ (item.sha256),
      lastModified: item.file.lastModified,
    }))
    .sort((a, b) => a.path.localeCompare(b.path));
  const name = snapshotNameInput.value.trim() || 'Untitled snapshot';

  return {
    id: createSnapshotId(),
    version: 1,
    name,
    createdAt: new Date().toISOString(),
    files,
  };
}

/**
 * Export the current preview selection as a snapshot JSON file.
 *
 * @returns {void}
 */
function exportCreatePreviewJson() {
  const snapshot = buildCreatePreviewSnapshot();

  if (snapshot.files.length === 0) {
    setStatus(createStatus, 'Add at least one hashed file before exporting.', 'warning');
    return;
  }

  try {
    exportSnapshot(snapshot);
    setStatus(createStatus, `Exported JSON preview for "${snapshot.name}".`, 'success');
  } catch {
    setStatus(createStatus, 'Could not export the JSON preview.', 'error');
  }
}

/**
 * Export the current preview selection as a Markdown table.
 *
 * @returns {void}
 */
function exportCreatePreviewMarkdown() {
  const snapshot = buildCreatePreviewSnapshot();

  if (snapshot.files.length === 0) {
    setStatus(createStatus, 'Add at least one hashed file before exporting.', 'warning');
    return;
  }

  const lines = [
    '# FileGuard Snapshot Preview',
    '',
    `- **Snapshot:** ${escapeMarkdownCell(snapshot.name)}`,
    `- **Generated at:** ${escapeMarkdownCell(snapshot.createdAt)}`,
    '',
    '| Path | Size | SHA-256 |',
    '| --- | ---: | --- |',
  ];

  for (const file of snapshot.files) {
    lines.push(
      `| ${escapeMarkdownCell(file.path)} | ${escapeMarkdownCell(formatBytes(file.size))} | ${escapeMarkdownCell(file.sha256)} |`,
    );
  }

  lines.push('');

  try {
    downloadTextFile(
      `${snapshotFileName(snapshot.name).replace(/\.json$/i, '')}-preview.md`,
      lines.join('\n'),
      'text/markdown',
    );
    setStatus(createStatus, `Exported Markdown preview for "${snapshot.name}".`, 'success');
  } catch {
    setStatus(createStatus, 'Could not export the Markdown preview.', 'error');
  }
}

/* Saved Snapshots */

/**
 * Turn a snapshot name into a safe JSON file name.
 *
 * @param {string} name
 * @returns {string}
 */
function snapshotFileName(name) {
  const base = name
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .slice(0, 80)
    .trim();

  return `${base || 'snapshot'}.json`;
}

/**
 * Download a snapshot as pretty-printed JSON.
 *
 * @param {import('./storage.js').Snapshot} snapshot
 * @returns {void}
 */
function exportSnapshot(snapshot) {
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = snapshotFileName(snapshot.name);
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Read a chosen JSON file, validate it and add it to saved snapshots.
 *
 * @param {File} file
 * @returns {Promise<void>}
 */
async function importSnapshotFile(file) {
  setStatus(savedStatus, `Reading "${file.name}"…`);

  let text;

  try {
    text = await file.text();
  } catch {
    setStatus(
      savedStatus,
      `Could not read "${file.name}". Choose a JSON snapshot file and try again.`,
      'error',
    );
    return;
  }

  let snapshot;

  try {
    snapshot = parseSnapshotJson(text);
  } catch (error) {
    setStatus(
      savedStatus,
      error instanceof Error ? error.message : 'That file is not a valid snapshot.',
      'error',
    );
    return;
  }

  let stored;

  try {
    stored = addSnapshot(snapshot);
  } catch (error) {
    setStatus(
      savedStatus,
      error instanceof Error ? error.message : 'Could not save the imported snapshot.',
      'error',
    );
    return;
  }

  renderSavedSnapshots();
  setStatus(
    savedStatus,
    `Imported "${stored.name}" with ${formatFileCount(stored.files.length)}.`,
    'success',
  );
  savedSnapshotsTitle.focus();
}

/**
 * Build one saved snapshot table row.
 *
 * @param {import('./storage.js').Snapshot} snapshot
 * @returns {HTMLTableRowElement}
 */
function buildSnapshotItem(snapshot) {
  const row = document.createElement('tr');
  const nameCell = document.createElement('td');
  const info = document.createElement('div');
  const name = document.createElement('span');
  const meta = document.createElement('span');
  const filesCell = document.createElement('td');
  const dateCell = document.createElement('td');
  const time = document.createElement('time');
  const actionsCell = document.createElement('td');
  const actions = document.createElement('div');
  const verifyButton = document.createElement('button');
  const exportButton = document.createElement('button');
  const deleteButton = document.createElement('button');
  const totalBytes = snapshot.files.reduce((total, file) => total + file.size, 0);

  row.className = 'snapshot-item';
  nameCell.className = 'snapshot-info';
  info.className = 'snapshot-name-wrap';
  name.className = 'snapshot-name';
  name.textContent = snapshot.name;
  meta.className = 'snapshot-meta';
  meta.textContent = formatBytes(totalBytes);
  info.append(name, meta);

  filesCell.className = 'snapshot-files';
  filesCell.textContent = formatFileCount(snapshot.files.length);

  dateCell.className = 'snapshot-date';
  time.dateTime = snapshot.createdAt;
  time.textContent = formatSavedDate(snapshot.createdAt);
  time.title = new Date(snapshot.createdAt).toLocaleString();
  dateCell.append(time);

  actionsCell.className = 'snapshot-actions-cell';
  actions.className = 'snapshot-actions';

  verifyButton.className = 'button pill-action';
  verifyButton.type = 'button';
  verifyButton.dataset.snapshotId = snapshot.id;
  verifyButton.dataset.action = 'verify';
  verifyButton.setAttribute('aria-label', `Verify files against snapshot ${snapshot.name}`);
  verifyButton.textContent = 'Verify';

  exportButton.className = 'button pill-action';
  exportButton.type = 'button';
  exportButton.dataset.snapshotId = snapshot.id;
  exportButton.dataset.action = 'export';
  exportButton.setAttribute('aria-label', `Export snapshot ${snapshot.name} as JSON`);
  exportButton.textContent = '↑ Export';

  deleteButton.className = 'button pill-action pill-action-danger';
  deleteButton.type = 'button';
  deleteButton.dataset.snapshotId = snapshot.id;
  deleteButton.dataset.action = 'delete';
  deleteButton.setAttribute('aria-label', `Delete snapshot ${snapshot.name}`);
  deleteButton.textContent = 'Delete';

  actions.append(verifyButton, exportButton, deleteButton);
  nameCell.append(info);
  actionsCell.append(actions);
  row.append(nameCell, filesCell, dateCell, actionsCell);

  return row;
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
    if (savedTableWrap) {
      savedTableWrap.hidden = true;
    }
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
  if (savedTableWrap) {
    savedTableWrap.hidden = sorted.length === 0;
  }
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

/* Verify Files */

const VERIFY_STATUS_ORDER = ['unchanged', 'modified', 'missing', 'added'];
const VERIFY_STATUS_LABELS = {
  unchanged: 'Unchanged',
  modified: 'Modified',
  missing: 'Missing',
  added: 'Added',
};

/**
 * Populate the snapshot picker, preserving the current selection when it
 * still exists.
 *
 * @returns {void}
 */
function renderVerifySnapshotOptions() {
  const previous = verifySnapshotSelect.value;
  let snapshots;

  try {
    snapshots = loadSnapshots();
  } catch (error) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = 'Snapshots could not be loaded';
    verifySnapshotSelect.replaceChildren(option);
    verifySnapshotSelect.disabled = true;
    verifySnapshotHint.textContent = 'Saved snapshots could not be loaded.';
    invalidateVerification();
    setStatus(
      verifyStatus,
      error instanceof Error ? error.message : 'Could not load saved snapshots.',
      'error',
    );
    updateVerifyControls();
    return;
  }

  const sorted = [...snapshots].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
  const optionFragment = document.createDocumentFragment();
  const placeholder = document.createElement('option');

  placeholder.value = '';
  placeholder.textContent = sorted.length === 0
    ? 'No saved snapshots yet'
    : 'Select a snapshot…';
  optionFragment.append(placeholder);

  for (const snapshot of sorted) {
    const option = document.createElement('option');

    option.value = snapshot.id;
    option.textContent = `${snapshot.name} — ${formatFileCount(snapshot.files.length)} · ${formatSavedDate(snapshot.createdAt)}`;
    optionFragment.append(option);
  }

  const selectionStillExists = sorted.some((snapshot) => snapshot.id === previous);

  verifySnapshotSelect.replaceChildren(optionFragment);
  verifySnapshotSelect.disabled = sorted.length === 0;
  verifySnapshotSelect.value = selectionStillExists ? previous : '';

  if (!selectionStillExists && previous !== '') {
    invalidateVerification();
    setStatus(verifyStatus, '');
  }

  verifySnapshotHint.textContent = sorted.length === 0
    ? 'Create a snapshot first, then come back to verify files.'
    : 'Choose the snapshot you want to compare against.';

  if (verifyStatus.dataset.tone === 'error') {
    setStatus(verifyStatus, '');
  }

  updateVerifyControls();
}

/**
 * Hide stale results after the snapshot or selected files change.
 *
 * @returns {void}
 */
function invalidateVerification() {
  currentVerificationReport = null;
  currentVerificationSnapshot = null;
  verifyResults.hidden = true;
  updateVerifyReportControls();
  verifyPlaceholder.hidden = false;
  verifyResultsMeta.textContent = '';
  verifyResultsBody.replaceChildren();
  resetVerifyFilters();
  verifyFilterCount.textContent = '';
  verifyFilterEmpty.hidden = true;
  verifyTableWrap.hidden = false;
  summaryUnchanged.textContent = '0';
  summaryModified.textContent = '0';
  summaryMissing.textContent = '0';
  summaryAdded.textContent = '0';
}

/**
 * Replace the verification selection with a new set of files and hash them
 * one at a time. Previous results, progress and filters are cleared.
 *
 * @param {PickedFile[]} entries
 * @returns {void}
 */
function replaceVerifyEntries(entries) {
  if (isVerifyHashing) {
    setStatus(verifyStatus, 'Wait for hashing to finish before choosing new files.', 'warning');
    return;
  }

  verifyFiles.clear();
  resetVerifyProgress();
  invalidateVerification();
  setStatus(verifyStatus, '');

  if (entries.length === 0) {
    renderVerifyFiles();
    setStatus(verifyStatus, 'No files were found in that selection.', 'warning');
    return;
  }

  let duplicates = 0;
  let large = 0;

  for (const entry of entries) {
    const path = normalizePath(entry.path) || entry.file.name;

    if (verifyFiles.has(path)) {
      duplicates += 1;
      continue;
    }

    verifyFiles.set(path, {
      file: entry.file,
      path,
      sha256: null,
      status: 'queued',
      error: null,
    });

    if (entry.file.size >= LARGE_FILE_BYTES) {
      large += 1;
    }
  }

  renderVerifyFiles();

  const duplicateNote = duplicates > 0
    ? `Skipped ${formatFileCount(duplicates)} because the same path appeared more than once in this selection.`
    : '';
  const notes = [];

  if (duplicateNote) {
    notes.push(duplicateNote);
  }

  if (large > 0) {
    notes.push(`${formatFileCount(large)} over 500 MB — hashing may take a while.`);
  }

  setStatus(verifyStatus, notes.join(' '), notes.length > 0 ? 'warning' : '');

  void runVerifyHashQueue(duplicateNote).catch((error) => {
    isVerifyHashing = false;
    resetVerifyProgress();

    for (const item of verifyFiles.values()) {
      if (item.status === 'hashing' || item.status === 'queued') {
        item.status = 'error';
        item.error = 'Hashing stopped unexpectedly.';
      }
    }

    setStatus(
      verifyStatus,
      error instanceof Error ? error.message : 'Hashing stopped unexpectedly.',
      'error',
    );
    renderVerifyFiles();
  });
}

/**
 * Hash queued verification files one at a time, updating progress after each.
 *
 * @param {string} [duplicateNote] Optional note about duplicates to keep in the
 *   completion message.
 * @returns {Promise<void>}
 */
async function runVerifyHashQueue(duplicateNote = '') {
  if (isVerifyHashing) {
    return;
  }

  const queue = Array.from(verifyFiles.values()).filter(
    (item) => item.status === 'queued',
  );

  if (queue.length === 0) {
    return;
  }

  isVerifyHashing = true;
  updateVerifyControls();
  verifyProgress.hidden = false;
  verifyProgressBar.value = 0;
  verifyProgressBar.textContent = '0%';
  verifyProgressLabel.textContent = 'Hashing files…';
  verifyProgressCount.textContent = `0 of ${queue.length}`;

  let completed = 0;

  for (const item of queue) {
    item.status = 'hashing';
    verifyProgressLabel.textContent = `Hashing ${item.path}`;
    verifyProgressCount.textContent = `${completed} of ${queue.length}`;
    updateVerifyControls();

    try {
      item.sha256 = await hashFile(item.file);
      item.status = 'done';
    } catch (error) {
      item.status = 'error';
      item.error = error instanceof Error ? error.message : 'Could not read this file.';
    }

    completed += 1;
    const percent = Math.round((completed / queue.length) * 100);
    verifyProgressBar.value = percent;
    verifyProgressBar.textContent = `${percent}%`;
    verifyProgressCount.textContent = `${completed} of ${queue.length}`;
    updateVerifyControls();
  }

  isVerifyHashing = false;
  resetVerifyProgress();

  const failedItems = queue.filter((item) => item.status === 'error');
  const hashed = queue.length - failedItems.length;
  const noteSuffix = duplicateNote ? ` ${duplicateNote}` : '';

  if (failedItems.length > 0) {
    const first = failedItems[0];
    const reason = first.error ?? 'Could not read this file.';
    const hashedLabel = hashed === 0
      ? 'No files were hashed'
      : `Hashed ${formatFileCount(hashed)}`;

    setStatus(
      verifyStatus,
      `${hashedLabel}. Could not hash ${formatFileCount(failedItems.length)}. First error — ${first.path}: ${reason}${noteSuffix}`,
      'error',
    );
  } else {
    setStatus(
      verifyStatus,
      `Hashed ${formatFileCount(hashed)}.${noteSuffix}`,
      duplicateNote ? 'warning' : 'success',
    );
  }

  renderVerifyFiles();
}

/**
 * Reset the verification progress display.
 *
 * @returns {void}
 */
function resetVerifyProgress() {
  verifyProgress.hidden = true;
  verifyProgressBar.value = 0;
  verifyProgressBar.textContent = '0%';
  verifyProgressLabel.textContent = 'Hashing files…';
  verifyProgressCount.textContent = '';
}

/**
 * Render the verification selection summary and controls.
 *
 * @returns {void}
 */
function renderVerifyFiles() {
  updateVerifyFileSummary();
  updateVerifyControls();
}

/**
 * @returns {void}
 */
function updateVerifyFileSummary() {
  const items = Array.from(verifyFiles.values());
  const totalBytes = items.reduce((total, item) => total + item.file.size, 0);
  const hasFiles = items.length > 0;

  verifyFileSummary.textContent = hasFiles
    ? `${formatFileCount(items.length)} · ${formatBytes(totalBytes)}`
    : 'No files selected';

  verifyClearButton.hidden = !hasFiles;
  verifyFilesEmpty.hidden = hasFiles;
}

/**
 * Enable or disable verification controls and describe what is still needed.
 *
 * @returns {void}
 */
function updateVerifyControls() {
  const items = Array.from(verifyFiles.values());
  const done = items.filter((item) => item.status === 'done').length;
  const failed = items.filter((item) => item.status === 'error').length;
  const pending = items.some(
    (item) => item.status === 'queued' || item.status === 'hashing',
  );
  const hasSnapshot = verifySnapshotSelect.value !== '';

  verifyChooseFilesButton.disabled = isVerifyHashing;
  verifyChooseFolderButton.disabled = isVerifyHashing;
  verifyClearButton.disabled = isVerifyHashing;
  verifyButton.disabled = isVerifyHashing || pending || !hasSnapshot || done === 0;
  verifyDropzone.classList.toggle('is-busy', isVerifyHashing);

  if (isVerifyHashing) {
    verifyHint.textContent = 'Hashing files…';
  } else if (!hasSnapshot && items.length === 0) {
    verifyHint.textContent = 'Select a snapshot and add files to verify.';
  } else if (!hasSnapshot) {
    verifyHint.textContent = 'Select a snapshot to compare against.';
  } else if (items.length === 0) {
    verifyHint.textContent = 'Add files or a folder to verify.';
  } else if (pending) {
    verifyHint.textContent = 'Hashing files…';
  } else if (done === 0) {
    verifyHint.textContent = failed > 0
      ? `No files are ready to verify. ${formatFileCount(failed)} could not be hashed.`
      : 'No files are ready to verify.';
  } else {
    const parts = [`${formatFileCount(done)} ready to verify.`];

    if (failed > 0) {
      parts.push(`${formatFileCount(failed)} could not be hashed and will be left out.`);
    }

    verifyHint.textContent = parts.join(' ');
  }
}

/**
 * Read files from a verification file or folder picker and reset the input.
 *
 * @param {HTMLInputElement} input
 * @returns {void}
 */
function handleVerifyFileInput(input) {
  const picked = input.files
    ? Array.from(input.files, (file) => ({ file, path: pathForPickerFile(file) }))
    : [];

  input.value = '';
  replaceVerifyEntries(picked);
}

/**
 * Handle a drop on the verification dropzone.
 *
 * @param {DataTransfer} dataTransfer
 * @returns {Promise<void>}
 */
async function handleVerifyDrop(dataTransfer) {
  if (isVerifyHashing) {
    setStatus(verifyStatus, 'Wait for hashing to finish before choosing new files.', 'warning');
    return;
  }

  setStatus(verifyStatus, 'Reading dropped items…');

  try {
    const entries = await readDroppedItems(dataTransfer);
    replaceVerifyEntries(entries);
  } catch (error) {
    setStatus(
      verifyStatus,
      `Could not read the dropped items: ${error instanceof Error ? error.message : 'Unknown error.'}`,
      'error',
    );
  }
}

/**
 * Compare the selected files with the chosen snapshot and render the report.
 *
 * @returns {void}
 */
function runVerification() {
  const snapshotId = verifySnapshotSelect.value;

  if (!snapshotId) {
    setStatus(verifyStatus, 'Select a snapshot to compare against.', 'warning');
    return;
  }

  const pending = Array.from(verifyFiles.values()).some(
    (item) => item.status === 'queued' || item.status === 'hashing',
  );

  if (isVerifyHashing || pending) {
    setStatus(verifyStatus, 'Wait for hashing to finish before verifying.', 'warning');
    return;
  }

  let snapshots;

  try {
    snapshots = loadSnapshots();
  } catch (error) {
    setStatus(
      verifyStatus,
      error instanceof Error ? error.message : 'Could not load saved snapshots.',
      'error',
    );
    return;
  }

  const snapshot = snapshots.find((saved) => saved.id === snapshotId);

  if (!snapshot) {
    renderVerifySnapshotOptions();
    setStatus(verifyStatus, 'That snapshot could not be found. Refreshing the list.', 'warning');
    return;
  }

  /** @type {Map<string, { size: number, sha256: string }>} */
  const currentFiles = new Map();
  let failed = 0;

  for (const item of verifyFiles.values()) {
    if (item.status === 'done' && item.sha256 !== null) {
      currentFiles.set(item.path, { size: item.file.size, sha256: item.sha256 });
    } else {
      failed += 1;
    }
  }

  if (currentFiles.size === 0) {
    setStatus(
      verifyStatus,
      'Add at least one file that has been hashed successfully.',
      'error',
    );
    return;
  }

  let report;

  try {
    report = verifySnapshot(snapshot, currentFiles);
  } catch (error) {
    setStatus(
      verifyStatus,
      error instanceof Error ? error.message : 'Could not compare these files.',
      'error',
    );
    return;
  }

  renderVerificationResults(report, snapshot);

  const counts = `${report.summary.unchanged} unchanged, ${report.summary.modified} modified, ${report.summary.missing} missing, ${report.summary.added} added`;
  const differences =
    report.summary.modified + report.summary.missing + report.summary.added;
  const tone = failed > 0 || differences > 0 ? 'warning' : 'success';
  const message = `Compared ${formatFileCount(currentFiles.size)} against "${snapshot.name}": ${counts}.`;
  const failedNote = failed === 1
    ? '1 file could not be hashed and was left out, so that path may appear as missing.'
    : `${formatFileCount(failed)} could not be hashed and were left out, so those paths may appear as missing.`;

  setStatus(verifyStatus, failed > 0 ? `${message} ${failedNote}` : message, tone);

  verifyResultsTitle.focus();
}

/**
 * Enable the reset button only when a search term or non-All status pill is active.
 *
 * @returns {void}
 */
function updateVerifyResetButton() {
  verifyResetFiltersButton.disabled =
    verifySearchQuery.length === 0 && verifyStatusFilter === 'all';
}

/**
 * Reset the results search and status pill to their defaults.
 *
 * @returns {void}
 */
function resetVerifyFilters() {
  verifySearchQuery = '';
  verifyStatusFilter = 'all';
  verifySearchInput.value = '';

  for (const pill of verifyFilterPills) {
    const isActive = pill.dataset.statusFilter === 'all';
    pill.classList.toggle('is-active', isActive);
    pill.setAttribute('aria-pressed', String(isActive));
  }

  updateVerifyResetButton();
}

/**
 * Highlight one status pill and re-render the visible rows.
 *
 * @param {string} status
 * @returns {void}
 */
function setVerifyStatusFilter(status) {
  if (status !== 'all' && !VERIFY_STATUS_ORDER.includes(status)) {
    return;
  }

  verifyStatusFilter = /** @type {'all' | 'unchanged' | 'modified' | 'missing' | 'added'} */ (status);

  for (const pill of verifyFilterPills) {
    const isActive = pill.dataset.statusFilter === status;
    pill.classList.toggle('is-active', isActive);
    pill.setAttribute('aria-pressed', String(isActive));
  }

  updateVerifyResetButton();
  renderVerifyRows();
}

/**
 * Build one verification result row using safe DOM APIs.
 *
 * @param {import('./verifier.js').VerificationEntry} entry
 * @returns {HTMLTableRowElement}
 */
function buildVerifyResultRow(entry) {
  const row = document.createElement('tr');
  const pathCell = document.createElement('td');
  const statusCell = document.createElement('td');
  const badge = document.createElement('span');
  const sizeCell = document.createElement('td');

  row.dataset.status = entry.status;

  pathCell.className = 'file-path';
  pathCell.textContent = entry.path;

  statusCell.className = 'status-cell';
  badge.className = `status-badge status-badge-${entry.status}`;
  badge.textContent = VERIFY_STATUS_LABELS[entry.status];
  statusCell.append(badge);

  sizeCell.className = 'file-size';

  if (entry.size === null) {
    sizeCell.textContent = '—';
  } else {
    sizeCell.textContent = formatBytes(entry.size);
    sizeCell.title = entry.status === 'missing'
      ? `${entry.size.toLocaleString()} bytes recorded in the snapshot`
      : `${entry.size.toLocaleString()} bytes`;
  }

  row.append(pathCell, statusCell, sizeCell);

  return row;
}

/**
 * Apply the current search text and status pill to the stored results.
 *
 * @returns {void}
 */
function renderVerifyRows() {
  const report = currentVerificationReport;

  if (!report) {
    return;
  }

  const entries = [];

  for (const status of VERIFY_STATUS_ORDER) {
    entries.push(...report.results[status]);
  }

  const query = verifySearchQuery.trim().toLowerCase();
  const visible = entries.filter((entry) => {
    const matchesStatus = verifyStatusFilter === 'all' || entry.status === verifyStatusFilter;
    const matchesSearch = query.length === 0 || entry.path.toLowerCase().includes(query);

    return matchesStatus && matchesSearch;
  });

  if (entries.length === 0) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');

    cell.colSpan = 3;
    cell.className = 'empty-copy';
    cell.textContent = 'No files were available to compare.';
    row.append(cell);
    verifyResultsBody.replaceChildren(row);
    verifyFilterCount.textContent = 'Showing 0 of 0';
    verifyFilterEmpty.hidden = true;
    verifyTableWrap.hidden = false;
    return;
  }

  verifyFilterCount.textContent = `Showing ${visible.length} of ${entries.length}`;

  if (visible.length === 0) {
    verifyResultsBody.replaceChildren();
    verifyFilterEmpty.hidden = false;
    verifyTableWrap.hidden = true;
    return;
  }

  const fragment = document.createDocumentFragment();

  for (const entry of visible) {
    fragment.append(buildVerifyResultRow(entry));
  }

  verifyResultsBody.replaceChildren(fragment);
  verifyFilterEmpty.hidden = true;
  verifyTableWrap.hidden = false;
}

/**
 * Render summary cards and the grouped status table.
 *
 * @param {import('./verifier.js').VerificationReport} report
 * @param {import('./storage.js').Snapshot} snapshot
 * @returns {void}
 */
function renderVerificationResults(report, snapshot) {
  currentVerificationReport = report;
  summaryUnchanged.textContent = String(report.summary.unchanged);
  summaryModified.textContent = String(report.summary.modified);
  summaryMissing.textContent = String(report.summary.missing);
  summaryAdded.textContent = String(report.summary.added);

  const checked = report.summary.unchanged + report.summary.modified + report.summary.added;
  verifyResultsMeta.textContent = `${formatFileCount(checked)} checked against "${snapshot.name}"`;

  resetVerifyFilters();
  renderVerifyRows();

  verifyPlaceholder.hidden = true;
  verifyResults.hidden = false;
  currentVerificationSnapshot = snapshot;
  updateVerifyReportControls();
}

/* Verification report export */

/**
 * Enable or hide the report export buttons based on whether a verification
 * report is currently displayed.
 *
 * @returns {void}
 */
function updateVerifyReportControls() {
  const hasReport = currentVerificationReport !== null && currentVerificationSnapshot !== null;

  verifyReportActions.hidden = !hasReport;
  verifyExportJsonButton.disabled = !hasReport;
  verifyExportMarkdownButton.disabled = !hasReport;
}

/**
 * Download a generated text file using a Blob URL.
 *
 * @param {string} fileName
 * @param {string} content
 * @param {string} mimeType
 * @returns {void}
 */
function downloadTextFile(fileName, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Build the downloadable report object from all verification results,
 * independent of the current search or status filter.
 *
 * @param {import('./verifier.js').VerificationReport} report
 * @param {import('./storage.js').Snapshot} snapshot
 * @returns {object}
 */
function buildVerificationReportData(report, snapshot) {
  const results = [];

  for (const status of VERIFY_STATUS_ORDER) {
    for (const entry of report.results[status]) {
      results.push({
        path: entry.path,
        status: entry.status,
        size: entry.size,
        sha256: entry.sha256,
        snapshotSize: entry.snapshotSize,
        snapshotSha256: entry.snapshotSha256,
      });
    }
  }

  return {
    snapshot: {
      id: snapshot.id,
      name: snapshot.name,
    },
    generatedAt: new Date().toISOString(),
    summary: {
      unchanged: report.summary.unchanged,
      modified: report.summary.modified,
      missing: report.summary.missing,
      added: report.summary.added,
      total: report.summary.total,
    },
    results,
  };
}

/**
 * Escape a value for use inside a Markdown table cell.
 *
 * @param {string | number | null} value
 * @returns {string}
 */
function escapeMarkdownCell(value) {
  if (value === null) {
    return '—';
  }

  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/`/g, '\\`')
    .replace(/\r?\n|\r/g, ' ')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Format one verification entry as a Markdown table row.
 *
 * @param {import('./verifier.js').VerificationEntry} entry
 * @returns {string}
 */
function formatVerificationMarkdownRow(entry) {
  const cells = [
    escapeMarkdownCell(entry.path),
    escapeMarkdownCell(VERIFY_STATUS_LABELS[entry.status] ?? entry.status),
    entry.size === null ? '—' : escapeMarkdownCell(formatBytes(entry.size)),
    escapeMarkdownCell(entry.sha256),
    entry.snapshotSize === null ? '—' : escapeMarkdownCell(formatBytes(entry.snapshotSize)),
    escapeMarkdownCell(entry.snapshotSha256),
  ];

  return `| ${cells.join(' | ')} |`;
}

/**
 * Build a Markdown verification report from all results.
 *
 * @param {import('./verifier.js').VerificationReport} report
 * @param {import('./storage.js').Snapshot} snapshot
 * @param {string} generatedAt ISO-8601 report timestamp.
 * @returns {string}
 */
function buildVerificationReportMarkdown(report, snapshot, generatedAt) {
  const lines = [
    '# FileGuard Verification Report',
    '',
    `- **Snapshot:** ${escapeMarkdownCell(snapshot.name)}`,
    `- **Snapshot ID:** ${escapeMarkdownCell(snapshot.id)}`,
    `- **Report timestamp:** ${escapeMarkdownCell(generatedAt)}`,
    '',
    '## Summary',
    '',
    '| Status | Count |',
    '| --- | ---: |',
    `| Unchanged | ${report.summary.unchanged} |`,
    `| Modified | ${report.summary.modified} |`,
    `| Missing | ${report.summary.missing} |`,
    `| Added | ${report.summary.added} |`,
    `| Total | ${report.summary.total} |`,
    '',
    '## Results',
    '',
    '| Path | Status | Size | SHA-256 | Snapshot size | Snapshot SHA-256 |',
    '| --- | --- | ---: | --- | ---: | --- |',
  ];

  for (const status of VERIFY_STATUS_ORDER) {
    for (const entry of report.results[status]) {
      lines.push(formatVerificationMarkdownRow(entry));
    }
  }

  if (report.summary.total === 0) {
    lines.push('| — | — | — | — | — | — |');
  }

  lines.push('');

  return lines.join('\n');
}

/**
 * Build the base file name for a report from its snapshot name.
 *
 * @param {string} snapshotName
 * @returns {string}
 */
function verificationReportBaseName(snapshotName) {
  return snapshotFileName(snapshotName).replace(/\.json$/i, '');
}

/**
 * Export the current verification report as JSON, including all results.
 *
 * @returns {void}
 */
function exportVerificationReportJson() {
  if (!currentVerificationReport || !currentVerificationSnapshot) {
    setStatus(verifyStatus, 'Run a verification before exporting a report.', 'warning');
    return;
  }

  const data = buildVerificationReportData(currentVerificationReport, currentVerificationSnapshot);

  try {
    downloadTextFile(
      `${verificationReportBaseName(currentVerificationSnapshot.name)}-verification-report.json`,
      JSON.stringify(data, null, 2),
      'application/json',
    );
    setStatus(
      verifyStatus,
      `Exported JSON verification report for "${currentVerificationSnapshot.name}".`,
      'success',
    );
  } catch {
    setStatus(verifyStatus, 'Could not export the verification report.', 'error');
  }
}

/**
 * Export the current verification report as Markdown, including all results.
 *
 * @returns {void}
 */
function exportVerificationReportMarkdown() {
  if (!currentVerificationReport || !currentVerificationSnapshot) {
    setStatus(verifyStatus, 'Run a verification before exporting a report.', 'warning');
    return;
  }

  const generatedAt = new Date().toISOString();
  const markdown = buildVerificationReportMarkdown(
    currentVerificationReport,
    currentVerificationSnapshot,
    generatedAt,
  );

  try {
    downloadTextFile(
      `${verificationReportBaseName(currentVerificationSnapshot.name)}-verification-report.md`,
      markdown,
      'text/markdown',
    );
    setStatus(
      verifyStatus,
      `Exported Markdown verification report for "${currentVerificationSnapshot.name}".`,
      'success',
    );
  } catch {
    setStatus(verifyStatus, 'Could not export the verification report.', 'error');
  }
}

/* Text File Diff */

/**
 * Decide whether a byte sample looks like binary rather than plain text.
 *
 * Flags NUL bytes outright and rejects samples where more than 5% of bytes
 * are non-whitespace control characters.
 *
 * @param {Uint8Array} bytes
 * @returns {boolean}
 */
function looksBinary(bytes) {
  const sampleLength = Math.min(bytes.length, 8192);

  if (sampleLength === 0) {
    return false;
  }

  let controlBytes = 0;

  for (let index = 0; index < sampleLength; index += 1) {
    const byte = bytes[index];

    if (byte === 0x00) {
      return true;
    }

    const isAllowedWhitespace =
      byte === 0x09 || byte === 0x0a || byte === 0x0c || byte === 0x0d;

    if ((byte < 0x20 && !isAllowedWhitespace) || byte === 0x7f) {
      controlBytes += 1;
    }
  }

  return controlBytes / sampleLength > 0.05;
}

/**
 * Split decoded text into lines, normalizing CRLF and CR line endings.
 *
 * @param {string} text
 * @returns {string[]}
 */
function splitDiffLines(text) {
  if (text.length === 0) {
    return [];
  }

  const normalized = text.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');

  if (lines[lines.length - 1] === '') {
    lines.pop();
  }

  return lines;
}

/**
 * Read and validate one text file for diffing.
 *
 * @param {File} file
 * @returns {Promise<string[]>} Lines of the file.
 * @throws {Error} With a user-facing message when the file is unreadable,
 *   looks binary, is not UTF-8 text, or exceeds the line limit.
 */
async function readDiffLines(file) {
  let buffer;

  try {
    buffer = await file.arrayBuffer();
  } catch {
    throw new Error(`Could not read "${file.name}". Try choosing it again.`);
  }

  const bytes = new Uint8Array(buffer);

  if (looksBinary(bytes)) {
    throw new Error(
      `"${file.name}" looks like a binary file. Choose a plain text file instead.`,
    );
  }

  let text;

  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error(
      `"${file.name}" does not look like plain UTF-8 text. Choose a plain text file instead.`,
    );
  }

  const lines = splitDiffLines(text);

  if (lines.length > MAX_DIFF_LINES) {
    throw new Error(
      `"${file.name}" has ${lines.length.toLocaleString()} lines, which is more than the ${MAX_DIFF_LINES.toLocaleString()}-line limit for text diff.`,
    );
  }

  return lines;
}

/**
 * Enable or disable diff controls based on the selected files and busy state.
 *
 * @returns {void}
 */
function updateDiffControls() {
  const hasBothFiles = diffOldFile !== null && diffNewFile !== null;

  diffCompareButton.disabled = isDiffComparing || !hasBothFiles;
  diffOldChooseButton.disabled = isDiffComparing;
  diffNewChooseButton.disabled = isDiffComparing;

  if (isDiffComparing) {
    diffHint.textContent = 'Comparing files…';
  } else if (!diffOldFile && !diffNewFile) {
    diffHint.textContent = 'Select the original and modified files to compare.';
  } else if (!diffOldFile) {
    diffHint.textContent = 'Select the original file to compare.';
  } else if (!diffNewFile) {
    diffHint.textContent = 'Select the modified file to compare.';
  } else {
    diffHint.textContent = 'Ready to compare both files.';
  }
}

/**
 * Clear the current diff output and restore the placeholder.
 *
 * @returns {void}
 */
function resetDiffOutput() {
  diffViewer.replaceChildren();
  diffViewer.hidden = true;
  diffPlaceholder.hidden = false;
  diffSummary.textContent = '';
}

/**
 * Store a selected file for one side of the comparison and clear stale output.
 *
 * @param {'old' | 'new'} version
 * @param {File} file
 * @returns {void}
 */
function setDiffFile(version, file) {
  if (isDiffComparing) {
    setStatus(
      diffStatus,
      'Wait for the current comparison to finish before choosing another file.',
      'warning',
    );
    return;
  }

  if (version === 'old') {
    diffOldFile = file;
    diffOldFileLabel.textContent = `${file.name} · ${formatBytes(file.size)}`;
  } else {
    diffNewFile = file;
    diffNewFileLabel.textContent = `${file.name} · ${formatBytes(file.size)}`;
  }

  resetDiffOutput();
  setStatus(diffStatus, '');
  updateDiffControls();
}

/**
 * Wire a diff dropzone to its choose button and file input.
 *
 * @param {{
 *   dropzone: HTMLElement,
 *   input: HTMLInputElement,
 *   chooseButton: HTMLButtonElement,
 *   version: 'old' | 'new'
 * }} options
 * @returns {void}
 */
function bindDiffDropzone({ dropzone, input, chooseButton, version }) {
  let dragDepth = 0;

  const resetDrag = () => {
    dragDepth = 0;
    dropzone.classList.remove('is-dragover');
  };

  diffDropzoneResetters.push(resetDrag);

  chooseButton.addEventListener('click', () => {
    if (!isDiffComparing) {
      input.click();
    }
  });

  input.addEventListener('change', () => {
    const file = input.files?.[0] ?? null;

    input.value = '';

    if (file) {
      setDiffFile(version, file);
    }
  });

  dropzone.addEventListener('dragenter', (event) => {
    if (!hasDraggedFiles(event)) {
      return;
    }

    event.preventDefault();
    dragDepth += 1;

    if (!isDiffComparing) {
      dropzone.classList.add('is-dragover');
    }
  });

  dropzone.addEventListener('dragover', (event) => {
    if (!hasDraggedFiles(event)) {
      return;
    }

    event.preventDefault();

    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = isDiffComparing ? 'none' : 'copy';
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
    const file = event.dataTransfer?.files?.[0] ?? null;

    if (!file) {
      event.preventDefault();
      resetDrag();
      setStatus(diffStatus, 'Drop a text file onto the dropzone.', 'warning');
      return;
    }

    event.preventDefault();
    resetDrag();
    setDiffFile(version, file);
  });
}

/**
 * Render the line-by-line diff result using safe DOM APIs.
 *
 * @param {import('./diff.js').DiffLine[]} result
 * @returns {void}
 */
function renderDiffResult(result) {
  const fragment = document.createDocumentFragment();
  let unchanged = 0;
  let removed = 0;
  let added = 0;

  for (const line of result) {
    const row = document.createElement('div');
    const marker = document.createElement('span');
    const text = document.createElement('span');

    if (line.type === 'added') {
      added += 1;
    } else if (line.type === 'removed') {
      removed += 1;
    } else {
      unchanged += 1;
    }

    row.className = `diff-line diff-line-${line.type}`;
    marker.className = 'diff-marker';
    marker.setAttribute('aria-hidden', 'true');
    marker.textContent = line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' ';
    text.className = 'diff-text';
    text.textContent = line.text;

    row.append(marker, text);
    fragment.append(row);
  }

  diffViewer.replaceChildren(fragment);
  diffSummary.textContent = `${unchanged.toLocaleString()} unchanged, ${removed.toLocaleString()} removed, ${added.toLocaleString()} added.`;
  diffPlaceholder.hidden = result.length > 0;
  diffViewer.hidden = result.length === 0;
}

/**
 * Read both selected files, compute the diff and render it.
 *
 * @returns {Promise<void>}
 */
async function compareDiffFiles() {
  if (isDiffComparing) {
    return;
  }

  if (!diffOldFile || !diffNewFile) {
    setStatus(
      diffStatus,
      'Choose both the original and modified files before comparing.',
      'warning',
    );
    return;
  }

  const oldFile = diffOldFile;
  const newFile = diffNewFile;

  isDiffComparing = true;
  updateDiffControls();
  resetDiffOutput();
  setStatus(diffStatus, 'Reading files…');

  try {
    const [oldLines, newLines] = await Promise.all([
      readDiffLines(oldFile),
      readDiffLines(newFile),
    ]);
    const result = diffLines(oldLines, newLines);

    renderDiffResult(result);

    if (result.length === 0) {
      setStatus(diffStatus, 'Both files are empty.');
    } else {
      setStatus(
        diffStatus,
        `Compared "${oldFile.name}" (original) with "${newFile.name}" (modified).`,
        'success',
      );
    }

    diffOutputTitle.focus();
  } catch (error) {
    resetDiffOutput();
    setStatus(
      diffStatus,
      error instanceof Error ? error.message : 'Could not compare those files.',
      'error',
    );
  } finally {
    isDiffComparing = false;
    updateDiffControls();
  }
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

if (createExportJsonButton) {
  createExportJsonButton.addEventListener('click', () => {
    exportCreatePreviewJson();
  });
}

if (createExportMarkdownButton) {
  createExportMarkdownButton.addEventListener('click', () => {
    exportCreatePreviewMarkdown();
  });
}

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
    verifyDragDepth = 0;
    dropzone.classList.remove('is-dragover');
    verifyDropzone.classList.remove('is-dragover');

    for (const resetDrag of diffDropzoneResetters) {
      resetDrag();
    }
  }
});

window.addEventListener('dragend', () => {
  dragDepth = 0;
  verifyDragDepth = 0;
  dropzone.classList.remove('is-dragover');
  verifyDropzone.classList.remove('is-dragover');

  for (const resetDrag of diffDropzoneResetters) {
    resetDrag();
  }
});

verifyFileInput.addEventListener('change', () => {
  handleVerifyFileInput(verifyFileInput);
});

verifyFolderInput.addEventListener('change', () => {
  handleVerifyFileInput(verifyFolderInput);
});

verifyChooseFilesButton.addEventListener('click', () => {
  if (!isVerifyHashing) {
    verifyFileInput.click();
  }
});

verifyChooseFolderButton.addEventListener('click', () => {
  if (!isVerifyHashing) {
    verifyFolderInput.click();
  }
});

verifyClearButton.addEventListener('click', () => {
  if (isVerifyHashing) {
    return;
  }

  verifyFiles.clear();
  resetVerifyProgress();
  invalidateVerification();
  setStatus(verifyStatus, '');
  renderVerifyFiles();
});

verifySnapshotSelect.addEventListener('change', () => {
  invalidateVerification();

  if (!isVerifyHashing) {
    setStatus(verifyStatus, '');
  }

  updateVerifyControls();
});

verifyButton.addEventListener('click', () => {
  runVerification();
});

verifyExportJsonButton.addEventListener('click', () => {
  exportVerificationReportJson();
});

verifyExportMarkdownButton.addEventListener('click', () => {
  exportVerificationReportMarkdown();
});

verifySearchInput.addEventListener('input', () => {
  verifySearchQuery = verifySearchInput.value;
  updateVerifyResetButton();
  renderVerifyRows();
});

verifyResetFiltersButton.addEventListener('click', () => {
  resetVerifyFilters();
  renderVerifyRows();
});

for (const pill of verifyFilterPills) {
  pill.addEventListener('click', () => {
    setVerifyStatusFilter(pill.dataset.statusFilter ?? 'all');
  });
}

verifyDropzone.addEventListener('dragenter', (event) => {
  if (!hasDraggedFiles(event)) {
    return;
  }

  event.preventDefault();
  verifyDragDepth += 1;

  if (!isVerifyHashing) {
    verifyDropzone.classList.add('is-dragover');
  }
});

verifyDropzone.addEventListener('dragover', (event) => {
  if (!hasDraggedFiles(event)) {
    return;
  }

  event.preventDefault();

  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = isVerifyHashing ? 'none' : 'copy';
  }
});

verifyDropzone.addEventListener('dragleave', (event) => {
  if (!hasDraggedFiles(event)) {
    return;
  }

  verifyDragDepth = Math.max(0, verifyDragDepth - 1);

  if (verifyDragDepth === 0) {
    verifyDropzone.classList.remove('is-dragover');
  }
});

verifyDropzone.addEventListener('drop', (event) => {
  event.preventDefault();
  verifyDragDepth = 0;
  verifyDropzone.classList.remove('is-dragover');

  if (event.dataTransfer) {
    void handleVerifyDrop(event.dataTransfer);
  }
});

bindDiffDropzone({
  dropzone: diffOldDropzone,
  input: diffOldInput,
  chooseButton: diffOldChooseButton,
  version: 'old',
});

bindDiffDropzone({
  dropzone: diffNewDropzone,
  input: diffNewInput,
  chooseButton: diffNewChooseButton,
  version: 'new',
});

diffCompareButton.addEventListener('click', () => {
  void compareDiffFiles();
});

updateDiffControls();

importSnapshotButton.addEventListener('click', () => {
  importSnapshotInput.click();
});

importSnapshotInput.addEventListener('change', () => {
  const file = importSnapshotInput.files?.[0] ?? null;

  importSnapshotInput.value = '';

  if (file) {
    void importSnapshotFile(file);
  }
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

  if (button.getAttribute('data-action') === 'verify') {
    window.location.hash = '#verify-files';
    showView('verify-files');
    renderVerifySnapshotOptions();
    verifySnapshotSelect.value = id;
    invalidateVerification();
    setStatus(verifyStatus, '');
    updateVerifyControls();
    return;
  }

  if (button.getAttribute('data-action') === 'export') {
    try {
      exportSnapshot(snapshot);
      setStatus(savedStatus, `Exported "${snapshot.name}".`, 'success');
    } catch {
      setStatus(savedStatus, 'Could not export that snapshot.', 'error');
    }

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

/* Theme toggle and About dialog */
const THEME_STORAGE_KEY = 'fileguard_theme';
const rootElement = document.documentElement;
const themeToggle = document.getElementById('theme-toggle');
const themeStateLabel = document.getElementById('theme-state-label');
const aboutOpenButton = document.getElementById('about-open');
const aboutModal = document.getElementById('about-modal');
const aboutCloseButton = document.getElementById('about-close');
const aboutCloseIconButton = document.getElementById('about-close-icon');

/** @type {HTMLElement | null} */
let lastFocusedBeforeModal = null;

/**
 * Read the saved theme preference.
 *
 * @returns {'light' | 'dark' | null}
 */
function readStoredTheme() {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);

    return stored === 'light' || stored === 'dark' ? stored : null;
  } catch {
    return null;
  }
}

/**
 * Apply a theme to the document and keep the header toggle in sync.
 *
 * @param {'light' | 'dark'} theme
 * @param {boolean} persist
 * @returns {void}
 */
function applyTheme(theme, persist) {
  rootElement.setAttribute('data-theme', theme);

  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // The theme still applies for this session when storage is unavailable.
    }
  }

  if (themeToggle) {
    themeToggle.setAttribute('aria-pressed', String(theme === 'dark'));
    themeToggle.setAttribute(
      'aria-label',
      theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode',
    );
  }

  if (themeStateLabel) {
    themeStateLabel.textContent = theme === 'dark' ? 'Dark' : 'Light';
  }
}

/**
 * Toggle between Light and Dark themes.
 *
 * @returns {void}
 */
function toggleTheme() {
  const current = rootElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  applyTheme(current === 'dark' ? 'light' : 'dark', true);
}

/**
 * Close the About dialog and restore focus.
 *
 * @returns {void}
 */
function closeAboutModal() {
  if (!aboutModal || aboutModal.hidden) {
    return;
  }

  aboutModal.hidden = true;
  document.body.style.removeProperty('overflow');

  const target = lastFocusedBeforeModal ?? aboutOpenButton;

  lastFocusedBeforeModal = null;

  if (target instanceof HTMLElement) {
    target.focus();
  }
}

/**
 * Open the About dialog and move focus inside it.
 *
 * @param {HTMLElement | null} trigger
 * @returns {void}
 */
function openAboutModal(trigger) {
  if (!aboutModal) {
    return;
  }

  lastFocusedBeforeModal = trigger ?? aboutOpenButton;
  aboutModal.hidden = false;
  document.body.style.overflow = 'hidden';

  if (aboutCloseIconButton instanceof HTMLElement) {
    aboutCloseIconButton.focus();
  } else {
    const dialog = aboutModal.querySelector('.modal');

    if (dialog instanceof HTMLElement) {
      dialog.focus();
    }
  }
}

/**
 * Keep Tab focus inside the open modal.
 *
 * @param {KeyboardEvent} event
 * @returns {void}
 */
function trapAboutModalFocus(event) {
  if (!aboutModal || aboutModal.hidden || event.key !== 'Tab') {
    return;
  }

  const focusable = Array.from(
    aboutModal.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((element) => element instanceof HTMLElement && !element.hasAttribute('hidden'));

  if (focusable.length === 0) {
    return;
  }

  const first = /** @type {HTMLElement} */ (focusable[0]);
  const last = /** @type {HTMLElement} */ (focusable[focusable.length - 1]);

  if (event.shiftKey && (document.activeElement === first || document.activeElement === aboutModal)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

applyTheme(readStoredTheme() ?? 'light', false);

if (themeToggle) {
  themeToggle.addEventListener('click', () => {
    toggleTheme();
  });
}

if (aboutOpenButton) {
  aboutOpenButton.addEventListener('click', () => {
    openAboutModal(aboutOpenButton);
  });
}

if (aboutModal) {
  aboutModal.addEventListener('click', (event) => {
    if (event.target === aboutModal) {
      closeAboutModal();
    }
  });
}

if (aboutCloseButton) {
  aboutCloseButton.addEventListener('click', closeAboutModal);
}

if (aboutCloseIconButton) {
  aboutCloseIconButton.addEventListener('click', closeAboutModal);
}

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') {
    return;
  }

  if (aboutModal && !aboutModal.hidden) {
    event.preventDefault();
    closeAboutModal();
  }
});

document.addEventListener('keydown', trapAboutModalFocus);
