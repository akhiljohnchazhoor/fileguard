# Project: FileGuard (Local File Integrity Checker)

Status: early development. Files listed below are the planned structure; create them as needed.

## Core Constraints
- 100% client-side, no backend. Vanilla HTML5, CSS3, ES6 modules only.
- No runtime dependencies, no build step, no frameworks.
- Privacy-first: never transmit file data or hashes. Make no network requests
  other than loading the app's own files (no CDNs, web fonts, analytics, or external icons).
- Use only the Web Crypto API for hashing.

## Run / Test
- ES modules need a server: `python3 -m http.server 8000`, then open http://localhost:8000
- crypto.subtle needs a secure context: use localhost (or https). Opening via a LAN IP breaks hashing.
- No test framework yet; verify manually in the browser and check the console for errors.

## Design
- Early stage: keep styling minimal and functional. A final visual design will come later.
- Put all colors, fonts, spacing and radii in CSS variables on :root, with no hardcoded colors elsewhere, so the theme can be changed in one place.
- Status badges: green = unchanged, amber = modified, red = missing, blue = added.
- Icons: Down Arrow (↓) for Import, Up Arrow (↑) for Export.
- Responsive and keyboard accessible, with visible focus states.

## Directory Structure
- `index.html`: single page with navigation (Create Snapshot, Verify Files, Saved Snapshots, Text File Diff).
- `css/styles.css`: CSS variables, dropzone states, status pills, diff viewer.
- `js/hasher.js`: `async hashFile(file)` using `file.arrayBuffer()` + `crypto.subtle.digest('SHA-256')`, returns hex string.
- `js/storage.js`: localStorage under key `fileguard_snapshots_v1`; try/catch for quota errors; validate JSON on import.
- `js/verifier.js`: O(N+M) comparison (index `files` into a `Map` by `path` first) returning `{ summary, results }` grouped as unchanged / modified / missing / added.
- `js/diff.js`: line-by-line LCS diff for two uploaded text files.
- `js/app.js`: DOM bindings, drag and drop, search/status filters, Markdown/JSON report downloads.

## Snapshot Format
{ "id": "unique-id", "version": 1, "name": "...", "createdAt": "ISO-8601",
  "files": [ { "path": "...", "size": 123, "sha256": "hex", "lastModified": 0 } ] }
- Modified = sha256 differs (size may be a quick pre-check; ignore lastModified).
- Folder uploads: use webkitRelativePath, stripping the root folder name before storing/comparing.
- Import: reject unknown version, validate sha256 (64 hex chars) and structure, regenerate id on collision.

## Conventions
- Small focused functions, one responsibility per module, JSDoc on exports.
- Show clear user-facing errors (bad JSON, storage full, unreadable file); never fail silently.
- Treat file names and imported JSON as untrusted: render with textContent/createElement, never innerHTML.
- Hash files sequentially with progress; warn on files above ~500 MB.
- Text diff: warn or refuse above ~5,000 lines (LCS is O(N*M)).

## Agent Rules
- Make small, targeted changes; don't rewrite files that weren't asked about.
- Never add runtime dependencies. Ask before adding dev-only tools or changing the directory structure.
- Don't touch the snapshot format without being asked, since it breaks saved data.
- Don't run git commit/push unless asked.