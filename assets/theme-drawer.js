import { Component } from '@theme/component';
import { trapFocus, removeTrapFocus } from '@theme/focus';
import { isPointWithinElement, lockScroll, onAnimationEnd, unlockScroll } from '@theme/utilities';
import { getScrollTop, scrollTo } from '@theme/scroll-container';

/** Viewport width below which the drawer opens as a modal overlay (no squeeze). */
const MODAL_BREAKPOINT = 990;

/**
 * A drawer that opens from the right side.
 *
 * On wide viewports (≥ 990px) the drawer squeezes page content alongside it.
 * The panel is a non-modal dialog (`show()`); we install a focus trap via
 * `trapFocus()` so Tab cycles within the drawer, mirroring the modal-mode
 * a11y contract. Focus moves to the close button on open and returns to
 * the trigger on close.
 *
 * On narrow viewports (< 990px) the drawer overlays with a backdrop. The
 * panel is a modal dialog (`showModal()`) — native focus trap, scroll-lock,
 * and ARIA semantics. Same focus-on-close-button + restore-on-close UX.
 *
 * A drawer with the `close-on-outside-click` attribute also closes when the
 * shopper clicks the page outside the panel on wide viewports, as a backdrop
 * click closes it on narrow ones. Drawers without it stay open beside the page.
 *
 * Dispatches {@link DrawerOpenEvent}, {@link DrawerCloseEvent} and the cancelable
 * {@link DrawerOutsideClickEvent}.
 *
 * @typedef {object} Refs
 * @property {HTMLDialogElement} panel - The dialog that owns all visual styles and animation.
 *
 * @extends {Component<Refs>}
 */
export class ThemeDrawer extends Component {
  requiredRefs = ['panel'];

  /** Monotonically increasing counter for z-index stacking of multiple open drawers. */
  static #stackOrder = 0;

  /**
   * The drawer whose sidebar focus trap is installed. `trapFocus()` keeps one
   * trap for the page, and a drawer restored from the previous page has none.
   * @type {ThemeDrawer | null}
   */
  static #focusTrapOwner = null;

  /** @type {boolean} */
  #isClosing = false;

  /** When true, the drawer will reopen after the current close animation finishes. */
  /** @type {{ enter?: 'inline-start' } | false} */
  #deferredOpen = false;

  /** Element to restore focus to when the drawer closes. */
  /** @type {HTMLElement | null} */
  #previouslyFocused = null;

  /**
   * Whether the latest primary pointer press started on the page outside the panel,
   * so that a drag out of the panel is not an outside click.
   */
  #isOutsidePress = false;

  /** Whether a press on the page lifted the sidebar focus trap until its click closes the drawer. */
  #isFocusTrapSuspended = false;

  /** @type {MediaQueryList} */
  #modalQuery = window.matchMedia(`(max-width: ${MODAL_BREAKPOINT - 1}px)`);

  /**
   * @returns {boolean} Whether the drawer is currently open.
   */
  get isOpen() {
    return this.hasAttribute('open');
  }

  connectedCallback() {
    super.connectedCallback();
    this.#modalQuery.addEventListener('change', this.#onModalBreakpointChange);

    // Sync the static stack counter with any --drawer-stack-order set by the
    // synchronous restore script (which runs before this module loads).
    const restoredOrder = Number(this.style.getPropertyValue('--drawer-stack-order') || 0);
    if (restoredOrder > ThemeDrawer.#stackOrder) {
      ThemeDrawer.#stackOrder = restoredOrder;
    }

    if (this.isOpen) {
      this.#onRestore();
    }
  }

  /**
   * Restore path: the inline script in theme-drawer.liquid set [open] on
   * <theme-drawer> + <dialog> before this module loaded. The dialog is
   * already visible — we just wire close listeners. We deliberately skip
   * trapFocus and focus moves: the user is loading a fresh page and
   * expects focus on main content, not inside a drawer left over from
   * the previous session.
   */
  #onRestore() {
    const { panel } = this.refs;
    if (this.#modalQuery.matches) {
      lockScroll(panel);
    }

    document.addEventListener('keydown', this.#onKeyDown);
    this.#addOutsideClickListeners();
    panel.addEventListener('click', this.#onBackdropClick);
    panel.addEventListener('close', this.#onNativeClose);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    unlockScroll(this.refs.panel);
    this.#modalQuery.removeEventListener('change', this.#onModalBreakpointChange);
    this.#removeEventListeners();
    this.#releaseFocusTrap();
    this.#deferredOpen = false;
  }

  /**
   * Closes the drawer when the user clicks the backdrop (outside the dialog
   * content area). Only meaningful in modal mode — in sidebar mode the
   * dialog has no backdrop so this handler is inert; `#onDocumentClick`
   * handles outside clicks there.
   *
   * The browser dispatches a backdrop click to the dialog itself. A click on
   * content in the panel targets that content, even when a click handler
   * removed it before the click reaches the panel (a cart item's Remove button
   * with reduced motion), so only the dialog's own target counts.
   *
   * @param {MouseEvent} event - The mouse event.
   */
  #onBackdropClick = (event) => {
    const { panel } = this.refs;

    if (event.target !== panel || isPointWithinElement(event.clientX, event.clientY, panel)) return;
    if (this.#hasOpenNestedDialog()) return;

    this.close();
  };

  /**
   * Records whether a primary pointer press starts outside the panel, so that a
   * text selection dragged from the panel onto the page does not close the
   * drawer. The press is classified now, before any click handler can change
   * the page under it. A secondary press never ends in a click, so it records no
   * outside press.
   *
   * The browser focuses a pressed page control before its `click` closes the
   * drawer, and the sidebar focus trap would pull that focus back into the
   * panel. A primary press on the page that can close the drawer therefore lifts
   * the trap first, so a field the shopper clicks is ready for typing.
   *
   * @param {PointerEvent} event - The pointer event.
   */
  #onDocumentPointerDown = (event) => {
    this.#isOutsidePress = event.button === 0 && this.#isOutsidePath(event.composedPath());

    if (!this.#isOutsidePress || ThemeDrawer.#focusTrapOwner !== this || this.#isFocusTrapSuspended) return;
    if (!this.#closesOnOutsideClick()) return;

    removeTrapFocus();
    this.#isFocusTrapSuspended = true;
  };

  /**
   * A press that the browser cancels, for example to start a drag or a scroll,
   * ends without a click, so the drawer stays open with its focus trap.
   */
  #onDocumentPointerCancel = () => {
    this.#isOutsidePress = false;
    this.#resumeFocusTrap();
  };

  /**
   * A mouse press can also end without a click or a cancel, for example a
   * Control-click on macOS, which opens the context menu. A mouse `click` follows
   * its `pointerup` in the same task, so the next task restores the focus trap
   * only when no click closed the drawer. A touch `click` can come in a later
   * task, so a touch press keeps the trap lifted until its click, its cancel or
   * the next key press.
   *
   * @param {PointerEvent} event - The pointer event.
   */
  #onDocumentPointerUp = (event) => {
    if (event.pointerType !== 'mouse' || !this.#isFocusTrapSuspended) return;

    setTimeout(() => this.#resumeFocusTrap());
  };

  /**
   * A touch press can end with neither a click nor a cancel, for example a tap on
   * a disabled control. A key press does not come before the click of a tap, so
   * the first key press restores a lifted focus trap before the key is handled,
   * and Tab stays in the drawer.
   */
  #onDocumentKeyDown = () => {
    this.#resumeFocusTrap();
  };

  /**
   * Closes a `close-on-outside-click` drawer in sidebar mode when the shopper
   * clicks the page outside the panel. The non-modal panel has no backdrop, so
   * these clicks never reach `#onBackdropClick`. The click still reaches its
   * target, and only the topmost drawer closes.
   *
   * The click's composed path is fixed when the click is dispatched, so a click
   * handler that removes the clicked node, such as a cart item's Remove button,
   * does not make a click in the panel look like an outside click. A keyboard or
   * scripted click (`detail` 0) has no press, so it does not close the drawer.
   * A {@link DrawerOutsideClickEvent} listener can cancel the close.
   *
   * @param {MouseEvent} event - The click event.
   */
  #onDocumentClick = (event) => {
    const isOutsidePress = this.#isOutsidePress;
    this.#isOutsidePress = false;

    const path = event.composedPath();
    if (isOutsidePress && event.detail > 0 && this.#isOutsidePath(path) && this.#closesOnOutsideClick()) {
      if (this.dispatchEvent(new DrawerOutsideClickEvent(path))) {
        this.#closeDialog({ outsideClick: true });
        return;
      }
    }

    this.#resumeFocusTrap();
  };

  /**
   * @returns {boolean} Whether a click on the page outside the panel closes this drawer now.
   */
  #closesOnOutsideClick() {
    if (!this.hasAttribute('close-on-outside-click') || this.#modalQuery.matches) return false;

    return this.isOpen && this.#isTopmost() && !this.#hasOpenNestedDialog();
  }

  /**
   * Restores the focus trap that a press on the page lifted, when that press did
   * not close the drawer. Focus stays where it is, so a panel field the shopper
   * is editing keeps it.
   */
  #resumeFocusTrap() {
    if (!this.#isFocusTrapSuspended) return;

    this.#isFocusTrapSuspended = false;
    trapFocus(this.refs.panel, { preventFocus: true });
  }

  /**
   * Installs the sidebar focus trap, so Tab cycles within the panel.
   */
  #trapFocus() {
    trapFocus(this.refs.panel);
    ThemeDrawer.#focusTrapOwner = this;
    this.#isFocusTrapSuspended = false;
  }

  /**
   * Removes the sidebar focus trap, including one that a press on the page lifted.
   */
  #releaseFocusTrap() {
    removeTrapFocus();
    ThemeDrawer.#focusTrapOwner = null;
    this.#isFocusTrapSuspended = false;
  }

  /**
   * A press or click in the panel, in another open modal dialog above the
   * drawer, or on the drawer's own trigger (which toggles the drawer itself) is
   * not outside.
   *
   * @param {EventTarget[]} path - The composed path of the press or click.
   * @returns {boolean} Whether the path lands on page content outside the drawer.
   */
  #isOutsidePath(path) {
    const { panel } = this.refs;
    const trigger = `[aria-controls="${this.id}"]`;
    let hasElement = false;

    for (const node of path) {
      if (!(node instanceof Element)) continue;
      if (node === panel || node.matches('dialog:modal') || node.matches(trigger)) return false;

      hasElement = true;
    }

    return hasElement;
  }

  /**
   * Listens in the capture phase, so that page components that stop a click
   * from propagating still close the drawer.
   */
  #addOutsideClickListeners() {
    document.addEventListener('pointerdown', this.#onDocumentPointerDown, true);
    document.addEventListener('pointercancel', this.#onDocumentPointerCancel, true);
    document.addEventListener('pointerup', this.#onDocumentPointerUp, true);
    document.addEventListener('click', this.#onDocumentClick, true);
    document.addEventListener('keydown', this.#onDocumentKeyDown, true);
  }

  /**
   * Closes the drawer when the browser closes the panel itself, e.g. on a close
   * request such as the Android Back button. The `close` event is queued, so
   * the drawer's own restack paths (`#bringToFront`, `#onModalBreakpointChange`)
   * call `panel.close()` and reopen before it arrives; the panel is open
   * again by then and the event is ignored.
   */
  #onNativeClose = () => {
    if (this.refs.panel.open) return;

    this.close();
  };

  /**
   * @returns {boolean} Whether the drawer panel contains an open dialog other than itself.
   */
  #hasOpenNestedDialog() {
    return this.#getOpenNestedDialog() !== null;
  }

  /**
   * @returns {HTMLDialogElement | null} The open dialog nested inside the drawer panel, if any.
   */
  #getOpenNestedDialog() {
    return /** @type {HTMLDialogElement | null} */ (this.refs.panel.querySelector('dialog[open]'));
  }

  /**
   * Switches the dialog between modal and non-modal when the viewport
   * crosses the modal breakpoint while the drawer is open.
   */
  #onModalBreakpointChange = () => {
    if (!this.isOpen) return;

    const { panel } = this.refs;
    const nestedDialog = this.#getOpenNestedDialog();
    const nestedActiveElement =
      nestedDialog?.contains(document.activeElement) && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    // Close the current dialog mode and immediately reopen in the new mode.
    // No animation — the drawer stays visually in place.
    panel.close();
    this.#releaseFocusTrap();

    if (this.#modalQuery.matches) {
      lockScroll(panel);
      panel.showModal();
    } else {
      unlockScroll(panel);
      panel.show();
      this.#trapFocus();
    }

    if (nestedDialog?.open) {
      this.#bringNestedDialogToFront(nestedDialog, nestedActiveElement);
    } else {
      this.#focusInitialElement();
    }

    // Ensure keydown, click and close listeners are registered. The sessionStorage
    // restore path bypasses open(), so these may not have been added yet.
    // addEventListener deduplicates identical listeners, so this is safe
    // even if they were already registered.
    document.addEventListener('keydown', this.#onKeyDown);
    this.#addOutsideClickListeners();
    panel.addEventListener('click', this.#onBackdropClick);
    panel.addEventListener('close', this.#onNativeClose);
  };

  /**
   * Closes the drawer when the user presses Escape.
   * preventDefault() suppresses the native dialog cancel event in modal mode.
   *
   * @param {KeyboardEvent} event - The keyboard event.
   */
  #onKeyDown = (event) => {
    if (event.key !== 'Escape') return;
    // isComposing: don't close while an Input Method Editor (e.g. Japanese,
    // Chinese, Korean input) consumes Escape to dismiss its candidate list —
    // can happen inside the cart's discount-code field.
    // defaultPrevented: let nested components handle Escape first.
    if (event.isComposing || event.defaultPrevented) return;
    if (!this.isOpen) return;
    if (!this.#isTopmost()) return;

    event.preventDefault();
    this.close();
  };

  /**
   * Shows the drawer.
   *
   * @param {object} [options]
   * @param {'inline-start'} [options.enter] - Slide direction. `'inline-start'` slides left-to-right (used when the chat docks).
   */
  open({ enter } = {}) {
    if (this.isOpen) {
      this.#bringToFront({ enter });
      return;
    }
    if (this.#isClosing) {
      this.#deferredOpen = { enter };
      return;
    }

    const { panel } = this.refs;

    ThemeDrawer.#stackOrder += 1;
    this.style.setProperty('--drawer-stack-order', String(ThemeDrawer.#stackOrder));

    const openClass =
      enter === 'inline-start' ? 'theme-drawer__dialog--opening-inline-start' : 'theme-drawer__dialog--opening';
    panel.classList.add(openClass);

    this.#previouslyFocused = /** @type {HTMLElement | null} */ (document.activeElement);

    if (this.#modalQuery.matches) {
      lockScroll(panel);
      panel.showModal();
    } else {
      panel.show();
      this.#trapFocus();
    }

    this.#focusInitialElement();

    onAnimationEnd(panel, () => panel.classList.remove(openClass), { subtree: false });

    this.setAttribute('open', '');
    this.dispatchEvent(new DrawerOpenEvent());

    document.addEventListener('keydown', this.#onKeyDown);
    this.#addOutsideClickListeners();
    panel.addEventListener('click', this.#onBackdropClick);
    panel.addEventListener('close', this.#onNativeClose);
  }

  /**
   * Bumps this drawer's z-index to the top of the stack and replays
   * the slide-in animation. Called when open() is invoked on an
   * already-open drawer.
   *
   * @param {object} [options]
   * @param {'inline-start'} [options.enter] - Slide direction.
   */
  #bringToFront({ enter } = {}) {
    const { panel } = this.refs;

    ThemeDrawer.#stackOrder += 1;
    this.style.setProperty('--drawer-stack-order', String(ThemeDrawer.#stackOrder));

    // In modal mode, dialogs live in the browser's top layer where z-index
    // is ignored — stacking follows showModal() call order. Re-calling
    // showModal() moves this dialog to the top of the stack.
    if (this.#modalQuery.matches && panel.open) {
      lockScroll(panel);
      panel.close();
      panel.showModal();
    }

    const openClass =
      enter === 'inline-start' ? 'theme-drawer__dialog--opening-inline-start' : 'theme-drawer__dialog--opening';
    panel.classList.add(openClass);
    onAnimationEnd(panel, () => panel.classList.remove(openClass), { subtree: false });

    // Re-fire so persistDrawerState picks up the new stack order.
    this.dispatchEvent(new DrawerOpenEvent());
  }

  #removeEventListeners() {
    const { panel } = this.refs;

    document.removeEventListener('keydown', this.#onKeyDown);
    document.removeEventListener('pointerdown', this.#onDocumentPointerDown, true);
    document.removeEventListener('pointercancel', this.#onDocumentPointerCancel, true);
    document.removeEventListener('pointerup', this.#onDocumentPointerUp, true);
    document.removeEventListener('click', this.#onDocumentClick, true);
    document.removeEventListener('keydown', this.#onDocumentKeyDown, true);
    this.#isOutsidePress = false;
    panel.removeEventListener('click', this.#onBackdropClick);
    panel.removeEventListener('close', this.#onNativeClose);
  }

  /**
   * Moves focus to the close button inside the drawer panel.
   * Every theme-drawer renders the close button via theme-drawer-header.
   * If a future drawer omits it, that drawer is responsible for its own focus management.
   */
  #focusInitialElement() {
    const closeButton = /** @type {HTMLElement | null} */ (
      this.refs.panel.querySelector('.theme-drawer__close-button')
    );
    closeButton?.focus();
  }

  /**
   * Reopens a nested modal after the drawer panel changes mode so it remains
   * above the drawer in the browser top layer.
   *
   * @param {HTMLDialogElement} dialog - The nested dialog to restack.
   * @param {HTMLElement | null} focusTarget - Element to refocus inside the nested dialog.
   */
  #bringNestedDialogToFront(dialog, focusTarget) {
    dialog.close();
    dialog.showModal();

    if (focusTarget && document.contains(focusTarget) && dialog.contains(focusTarget)) {
      focusTarget.focus();
    }
  }

  /**
   * Slides the drawer out, waits for the animation, then closes the dialog.
   *
   * @param {object} [options]
   * @param {boolean} [options.outsideClick] - The shopper clicked the page outside the panel.
   */
  async #closeDialog({ outsideClick = false } = {}) {
    if (!this.isOpen) return;
    if (this.#isClosing) return;
    this.#isClosing = true;

    this.#removeEventListeners();
    this.#releaseFocusTrap();

    const { panel } = this.refs;

    // In modal mode the page behind the drawer is scroll-locked, so the shopper's
    // position cannot legitimately change while it is open. Releasing that lock,
    // closing the dialog, and restoring focus can each move the root scroller,
    // leaving the shopper at the top of the page instead of where they were
    // browsing. Capture the offset up front and re-apply it once the drawer is gone.
    const closingAsModal = this.#modalQuery.matches;
    const scrollTopWhileLocked = closingAsModal ? getScrollTop() : null;

    this.removeAttribute('open');
    this.dispatchEvent(new DrawerCloseEvent());

    unlockScroll(panel);

    if (panel.open) {
      // Cancel any in-progress open animation before starting the close.
      panel.classList.remove('theme-drawer__dialog--opening', 'theme-drawer__dialog--opening-inline-start');

      panel.classList.add('theme-drawer__dialog--closing');
      await onAnimationEnd(panel, undefined, { subtree: false });
      panel.classList.remove('theme-drawer__dialog--closing');
    }

    panel.close();
    this.style.removeProperty('--drawer-stack-order');

    if (!document.querySelector('theme-drawer[open]')) {
      ThemeDrawer.#stackOrder = 0;
    }

    const trigger = this.#previouslyFocused;
    this.#previouslyFocused = null;
    // After an outside click, focus stays on the page element that the shopper
    // clicked. It goes back to the trigger only when it was lost with the panel.
    const { activeElement } = document;
    const keepFocus =
      outsideClick &&
      activeElement instanceof HTMLElement &&
      activeElement !== document.body &&
      !panel.contains(activeElement);
    // A Section Rendering API morph between open and close can replace the
    // trigger node. The JS reference stays valid but the element is detached
    // from the live DOM — and .focus() on a detached node is a silent no-op,
    // so we explicitly check and fall back to a fresh query.
    // preventScroll on a modal close: the captured offset is re-applied below,
    // so the trigger is back on screen by construction. Also on an outside click,
    // where the shopper points at the page and a jump to the trigger would move it.
    // Any other sidebar close locks no scroll and restores no offset, and the
    // shopper can scroll while it is open — there the browser should still bring
    // the restored focus target into view rather than leaving keyboard focus off screen.
    const preventScroll = closingAsModal || outsideClick;
    if (!keepFocus) {
      if (trigger && document.contains(trigger)) {
        trigger.focus({ preventScroll });
      } else {
        /** @type {HTMLElement | null} */ (document.querySelector(`[aria-controls="${this.id}"]`))?.focus({
          preventScroll,
        });
      }
    }

    if (scrollTopWhileLocked != null && getScrollTop() !== scrollTopWhileLocked) {
      scrollTo({ top: scrollTopWhileLocked, behavior: 'instant' });
    }

    this.#isClosing = false;

    // Reconcile: if open() was called during the close animation, reopen now.
    if (this.#deferredOpen) {
      const options = this.#deferredOpen;
      this.#deferredOpen = false;
      this.open(options);
    }
  }

  /**
   * Closes the drawer.
   */
  async close() {
    if (this.#isClosing) {
      // A close is already in progress — cancel any deferred open so the
      // drawer stays closed when the animation finishes.
      this.#deferredOpen = false;
      return;
    }
    await this.#closeDialog();
  }

  /**
   * Toggles the drawer. If the drawer is open but not the topmost in the
   * stack, it is brought to front instead of closed.
   */
  toggle() {
    if (this.isOpen && this.#isTopmost()) {
      return this.close();
    }
    return this.open();
  }

  /**
   * @returns {boolean} Whether this drawer has the highest stack order among all open drawers.
   */
  #isTopmost() {
    const myOrder = Number(this.style.getPropertyValue('--drawer-stack-order') || 0);
    for (const other of document.querySelectorAll('theme-drawer[open]')) {
      if (other === this) continue;
      const otherOrder = Number(/** @type {HTMLElement} */ (other).style.getPropertyValue('--drawer-stack-order') || 0);
      if (otherOrder > myOrder) return false;
    }
    return true;
  }
}

if (!customElements.get('theme-drawer')) {
  customElements.define('theme-drawer', ThemeDrawer);
}

export class DrawerOpenEvent extends CustomEvent {
  constructor() {
    super(DrawerOpenEvent.eventName, { bubbles: true });
  }

  static eventName = 'theme-drawer:open';
}

export class DrawerCloseEvent extends CustomEvent {
  constructor() {
    super(DrawerCloseEvent.eventName, { bubbles: true });
  }

  static eventName = 'theme-drawer:close';
}

/**
 * Dispatched on a `close-on-outside-click` drawer before a click outside its
 * panel closes it. Call `preventDefault()` to keep the drawer open.
 *
 * @extends {CustomEvent<{ path: EventTarget[] }>}
 */
export class DrawerOutsideClickEvent extends CustomEvent {
  /**
   * @param {EventTarget[]} path - The composed path of the click, from its target up to the window.
   */
  constructor(path) {
    super(DrawerOutsideClickEvent.eventName, { bubbles: true, cancelable: true, detail: { path } });
  }

  static eventName = 'theme-drawer:outside-click';
}
