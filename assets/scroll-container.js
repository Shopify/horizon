import { prefersReducedMotion } from '@theme/utilities';

const PAGE_WRAPPER_SELECTOR = '.page-wrapper';
const SQUEEZE_QUERY = window.matchMedia('(min-width: 990px)');

/**
 * Returns the current page scroll container.
 * In the squeeze layout (desktop ≥990px), `.page-wrapper` is the scroll container instead of
 * `document.scrollingElement`. On mobile, the document root scrolls natively so the address bar
 * can hide/show.
 *
 * @returns {Element} The scroll container element
 */
function getScrollContainer() {
  if (SQUEEZE_QUERY.matches) {
    return document.querySelector(PAGE_WRAPPER_SELECTOR) ?? document.scrollingElement ?? document.documentElement;
  }
  return document.scrollingElement ?? document.documentElement;
}

/**
 * Returns the current scroll position of the page scroll container.
 *
 * @returns {number} The scrollTop value
 */
function getScrollTop() {
  return getScrollContainer().scrollTop;
}

/**
 * Scrolls the page scroll container to the specified position.
 *
 * @param {ScrollToOptions} options - The scroll options (top, left, behavior)
 */
function scrollTo(options) {
  getScrollContainer().scrollTo(options);
}

/**
 * Manual scroll restoration for `.page-wrapper` as scroll container.
 *
 * On desktop (≥990px), the browser restores scroll on `document.scrollingElement`, which
 * has `overflow: hidden` in the squeeze layout and can never scroll. We disable native
 * restoration and handle it via `history.state` instead.
 *
 * On mobile (<990px), `document.scrollingElement` IS the scroll container, so native
 * restoration works perfectly — leave it enabled to avoid a one-frame flash from rAF.
 *
 * Save: `pagehide` — fires exactly once per navigation, captures the exact scroll position
 * at the moment the user leaves. More accurate than debounced scroll (which can be stale
 * if the user scrolls and immediately clicks a link).
 *
 * Restore: unconditional `pageshow` — Horizon uses cross-document view transitions, so
 * `pageshow` fires on every navigation (both bfcache and fresh loads). `popstate` is not
 * used because it doesn't fire for cross-document back navigation.
 */
if (SQUEEZE_QUERY.matches) {
  history.scrollRestoration = 'manual';
}

SQUEEZE_QUERY.addEventListener('change', () => {
  history.scrollRestoration = SQUEEZE_QUERY.matches ? 'manual' : 'auto';
});

/**
 * Saves the current scroll position into the current history entry.
 */
function saveScrollPosition() {
  try {
    const currentState = typeof history.state === 'object' && history.state !== null ? history.state : {};
    history.replaceState({ ...currentState, scrollTop: getScrollContainer().scrollTop }, '');
  } catch (_) {
    // replaceState can throw if the state object exceeds the browser's size limit
  }
}

window.addEventListener('pagehide', saveScrollPosition);

/**
 * Restores a saved scroll position onto the current scroll container.
 *
 * @param {number} savedScrollTop
 */
function restoreSavedScrollTop(savedScrollTop) {
  if (!Number.isFinite(savedScrollTop) || savedScrollTop < 0) return;

  const container = getScrollContainer();
  const maxScrollTop = Math.max(0, container.scrollHeight - container.clientHeight);
  const targetScrollTop = Math.min(savedScrollTop, maxScrollTop);

  // Use scrollTo with 'instant' to override CSS scroll-behavior: smooth on .page-wrapper
  container.scrollTo({ top: targetScrollTop, behavior: 'instant' });
}

window.addEventListener('pageshow', () => {
  const scrollTop = history.state?.scrollTop;
  if (scrollTop == null) return;

  requestAnimationFrame(() => {
    restoreSavedScrollTop(scrollTop);
  });
});

/**
 * Same-document scroll restoration for pushState navigation.
 *
 * `pagehide`/`pageshow` only fire for cross-document navigations. For same-document
 * pushState navigation (filters, pagination), we patch pushState to auto-save scroll
 * position before each new entry, and restore on popstate (back/forward).
 */
const originalPushState = history.pushState.bind(history);
history.pushState = function (state, title, url) {
  saveScrollPosition();
  originalPushState(state, title, url);
};

window.addEventListener('popstate', () => {
  const scrollTop = history.state?.scrollTop;
  if (scrollTop == null) return;

  requestAnimationFrame(() => {
    restoreSavedScrollTop(scrollTop);
  });
});

/** The pixels that an arrow key scrolls, as in Chromium and WebKit. */
const KEYBOARD_LINE_STEP = 40;

/** The part of the visible height that Page Up, Page Down and Space scroll, as in Chromium. */
const KEYBOARD_PAGE_FRACTION = 0.875;

/**
 * The target of the newest pointer press. While it is in the document, the browser scrolls from it.
 *
 * @type {EventTarget | null}
 */
let pointerPressTarget = null;

/**
 * The newest keyboard scroll of `.page-wrapper` while its smooth scroll runs, so that a key pressed
 * meanwhile adds to its destination.
 *
 * @type {{ from: number, to: number } | null}
 */
let keyboardScroll = null;

/**
 * Forgets the newest keyboard scroll when it ends or another way of scrolling takes over, so that
 * the next key scrolls from where the page is.
 */
function forgetKeyboardScroll() {
  keyboardScroll = null;
}

window.addEventListener(
  'pointerdown',
  (event) => {
    pointerPressTarget = event.target;
    forgetKeyboardScroll();
  },
  { capture: true, passive: true }
);

window.addEventListener('wheel', forgetKeyboardScroll, { capture: true, passive: true });

window.addEventListener(
  'scrollend',
  (event) => {
    if (event.target instanceof Element && event.target.matches(PAGE_WRAPPER_SELECTOR)) forgetKeyboardScroll();
  },
  { capture: true }
);

/**
 * Whether the browser has no element to scroll from: no element has focus, the newest pointer
 * press is not in the document, and the page has no selection or caret.
 *
 * @returns {boolean}
 */
function hasNoKeyboardScrollStart() {
  const { activeElement } = document;
  if (activeElement && activeElement !== document.body && activeElement !== document.documentElement) return false;
  if (pointerPressTarget instanceof Node && pointerPressTarget.isConnected) return false;

  const selection = document.getSelection();
  return !selection || selection.type === 'None';
}

/**
 * Returns the scroll offset that a scroll key moves the scroll container to, before it is kept inside
 * the scroll range, or `null` when the key does not scroll.
 *
 * @param {KeyboardEvent} event
 * @param {Element} container
 * @param {number} start - The offset to scroll from.
 * @returns {number | null}
 */
function keyboardScrollOffset(event, container, start) {
  const page = Math.max(Math.floor(container.clientHeight * KEYBOARD_PAGE_FRACTION), 1);

  if (event.key === ' ') return start + (event.shiftKey ? -page : page);
  if (event.shiftKey) return null;

  switch (event.key) {
    case 'ArrowDown':
      return start + KEYBOARD_LINE_STEP;
    case 'ArrowUp':
      return start - KEYBOARD_LINE_STEP;
    case 'PageDown':
      return start + page;
    case 'PageUp':
      return start - page;
    case 'End':
      return container.scrollHeight;
    case 'Home':
      return 0;
    default:
      return null;
  }
}

/**
 * Keyboard scrolling of `.page-wrapper` before the shopper focuses or presses anything.
 *
 * In the squeeze layout (desktop ≥990px) the document cannot scroll. A browser scrolls from the
 * focused element, or else from the element of the newest pointer press, and with neither it scrolls
 * the document. So on a fresh page load the arrow keys, Page Up, Page Down, Space, Home and End do
 * nothing. This handler scrolls `.page-wrapper` for them instead. It moves no focus, so the skip link
 * stays the first Tab stop and no focus ring shows. Once focus, a pointer press or a selection gives
 * the browser an element to scroll from, the browser scrolls as usual.
 *
 * It listens on `window` in the bubble phase, after every other listener, and skips a key that a
 * component already handled. A key that the browser keeps also ends a pending keyboard scroll,
 * because the browser may scroll the page with it.
 *
 * @param {KeyboardEvent} event
 */
function scrollPageWrapperWithKey(event) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    !SQUEEZE_QUERY.matches ||
    document.documentElement.hasAttribute('scroll-lock') ||
    !hasNoKeyboardScrollStart()
  ) {
    forgetKeyboardScroll();
    return;
  }

  const container = document.querySelector(PAGE_WRAPPER_SELECTOR);
  if (!container) return;

  const current = container.scrollTop;
  const pending = keyboardScroll;
  const isScrolling =
    pending !== null && current >= Math.min(pending.from, pending.to) && current <= Math.max(pending.from, pending.to);
  const start = isScrolling ? pending.to : current;
  const offset = keyboardScrollOffset(event, container, start);
  if (offset === null) return;

  event.preventDefault();

  const maxScrollTop = Math.max(0, container.scrollHeight - container.clientHeight);
  const top = Math.min(Math.max(offset, 0), maxScrollTop);
  keyboardScroll = { from: current, to: top };
  container.scrollTo({ top, behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
}

window.addEventListener('keydown', scrollPageWrapperWithKey);

/**
 * Returns the appropriate target for listening to scroll events.
 * On desktop (≥990px), `.page-wrapper` emits scroll events directly.
 * On mobile, the document root scrolls natively and scroll events bubble to `document`.
 *
 * @returns {EventTarget} The target to call addEventListener('scroll', ...) on
 */
function getScrollEventTarget() {
  if (SQUEEZE_QUERY.matches) {
    return document.querySelector(PAGE_WRAPPER_SELECTOR) ?? document;
  }
  return document;
}

/**
 * Returns the appropriate root for an IntersectionObserver monitoring the scroll container.
 * On desktop (≥990px), `.page-wrapper` must be set as the explicit root.
 * On mobile, `null` uses the viewport root (the IntersectionObserver default).
 *
 * @returns {Element | null} The root option for IntersectionObserver
 */
function getIntersectionRoot() {
  if (SQUEEZE_QUERY.matches) {
    return document.querySelector(PAGE_WRAPPER_SELECTOR) ?? null;
  }
  return null;
}

export {
  getScrollContainer,
  getScrollTop,
  scrollTo,
  getScrollEventTarget,
  getIntersectionRoot,
  SQUEEZE_QUERY as scrollContainerMediaQuery,
};
