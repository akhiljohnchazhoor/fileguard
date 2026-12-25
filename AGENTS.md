# AGENT.md — FileGuard (Production / Finished State)

## Project Overview
FileGuard is a completed, zero-dependency, browser-based file integrity and text diff tool. It runs 100% locally using vanilla HTML, CSS, ES modules, the FileReader API, the Web Crypto API (SHA-256), and `localStorage`. No files or hashes are ever uploaded.

## Status & Change Policy
- **Status:** Complete / Maintenance mode. All 5 views (`Create Snapshot`, `Verify Files`, `Saved Snapshots`, `Text File Diff`, `About`) are finalized and deployed.
- **Minimal-change rule:** Prefer surgical, targeted edits over broad refactors. Do not restructure working modules, rename files, or rewrite layouts unless explicitly requested.
- **No new dependencies:** Do not introduce frameworks, build tools, bundlers, or external runtime libraries.

## Design System (Locked)
Preserve exact visual parity with the finalized Figma (Polaris-UI style) prototype:
- **Background:** Warm off-white (`#F6F6F2`)
- **Cards:** Pure white (`#FFFFFF`), `1px solid #E5E5E0` border, `20px` border-radius
- **Accents:** Primary `#111111`, Secondary `#555555`
- **Buttons / Tabs:** `999px` pill radius
- **Typography:**
  - UI, headings, tabs, buttons, and body text: `Inter` (`400`, `500`, `600`, `700`) with tight heading letter-spacing (`-0.02em` to `-0.03em`)
  - Monospace (`ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`): **strictly** for SHA-256 hashes and the Text File Diff preview box
- **Layout:** Keep existing header, nav tab spacing, footer placement, and horizontal `Actions` column alignment in `Saved Snapshots` untouched unless asked.

## Architecture & Conventions
- Maintain vanilla ES module separation across views and utilities.
- Keep all hashing (`crypto.subtle.digest`), snapshot import/export (JSON/Markdown), and LCS-based line diffing strictly client-side.
- Keep external links (e.g., GitHub repo) opening in a new tab with `target="_blank" rel="noopener noreferrer"`.
- Maintain clean relative paths for static assets (e.g., `screenshots/*.png`).

## Verification Before Finishing Any Edit
1. Confirm no regressions in all 5 views (`#create-snapshot`, `#verify-files`, `#saved-snapshots`, `#text-diff`, `#about`).
2. Confirm `Inter` renders globally and monospace appears only in hashes and diff output.
3. Confirm no console errors and no broken local storage state.