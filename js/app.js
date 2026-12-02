/*
 * FileGuard — view navigation.
 * Layout and view switching only. File selection, hashing, storage and diffing are not wired up yet.
 */

const DEFAULT_VIEW = 'create-snapshot';

/** @type {NodeListOf<HTMLElement>} */
const panels = document.querySelectorAll('[data-view-panel]');

/** @type {NodeListOf<HTMLAnchorElement>} */
const links = document.querySelectorAll('[data-view-link]');

/** @type {Set<string>} */
const viewIds = new Set(Array.from(panels, (panel) => panel.id));

/** @type {string | null} */
let activeView = null;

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

window.addEventListener('hashchange', () => {
  syncFromHash();
});

syncFromHash({ focusHeading: false });