import { DestroyRef, DOCUMENT, inject, Service, signal } from '@angular/core';

import type { MessageHost } from '../../interfaces/overlay/message-host';
import type { SheetHost } from '../../interfaces/overlay/sheet-host';
import { focusEdge } from './focus-edge';

/**
 * Ionic overlays that are modal, with the prefix of their lifecycle events
 * (`ionModalWillPresent`, `ionAlertDidDismiss`, …). Selects, date pickers and
 * the app's loading message open one of these. Toasts are status messages that
 * never take focus and are left out, but for those that stay in reach.
 */
const MODAL_OVERLAY_EVENT_PREFIXES: Readonly<Record<string, string>> = {
  'ion-modal': 'ionModal',
  'ion-popover': 'ionPopover',
  'ion-alert': 'ionAlert',
  'ion-action-sheet': 'ionActionSheet',
  'ion-loading': 'ionLoading',
};

const MODAL_OVERLAYS = Object.keys(MODAL_OVERLAY_EVENT_PREFIXES).join(',');

const MESSAGE = 'ion-toast';

/** All overlay hosts, toasts included, to tell the page apart from them. */
const ALL_OVERLAYS = `${MODAL_OVERLAYS},${MESSAGE}`;

const LIFECYCLE_EVENTS = Object.values(MODAL_OVERLAY_EVENT_PREFIXES).flatMap(
  (prefix) =>
    ['WillPresent', 'DidPresent', 'WillDismiss', 'DidDismiss'].map(
      (phase) => prefix + phase,
    ),
);

const MESSAGE_COMES = 'ionToastWillPresent';
const MESSAGE_GOES = 'ionToastWillDismiss';

/** Children of the overlay root that are never rendered. */
const UNRENDERED = new Set(['LINK', 'META', 'SCRIPT', 'STYLE', 'TEMPLATE']);

/** Marks the focus guards, which are neither overlay nor page. */
const FOCUS_GUARD = 'data-overlay-focus-guard';

/** Ionic's own opt-out of its focus trap, read from the overlay on top. */
const NO_FOCUS_TRAP = 'ion-disable-focus-trap';

/** What Ionic hides behind an overlay that blocks the page. */
const VIEW_CONTAINER = 'ion-router-outlet, #ion-view-container-root';

const CONCEALING_ATTRIBUTES = ['aria-hidden', 'inert'] as const;
type ConcealingAttribute = (typeof CONCEALING_ATTRIBUTES)[number];
type SavedAttributes = Record<ConcealingAttribute, string | null>;

/** Properties of an Ionic overlay host that decide how it stacks. */
interface OverlayHost extends HTMLElement, SheetHost {
  /** Rises with every overlay created or moved; Ionic's z-index follows it. */
  overlayIndex?: number;
  showBackdrop?: boolean;
  backdropBreakpoint?: number;
  focusTrap?: boolean;
}

/**
 * Same rule as Ionic's for hiding the page: without a backdrop, with a
 * backdrop only above a breakpoint or without focus trap, the content behind
 * the overlay stays usable. Behind a sheet that ends above something, that
 * alone does.
 */
function blocksWhatIsBehind(overlay: OverlayHost): boolean {
  return (
    overlay.endsAbove !== undefined ||
    (overlay.focusTrap !== false &&
      overlay.showBackdrop !== false &&
      !((overlay.backdropBreakpoint ?? 0) > 0))
  );
}

function stackLevel(overlay: OverlayHost): number {
  return overlay.overlayIndex ?? 0;
}

/**
 * The page next to the overlays: everything in the root Ionic presents
 * overlays in (ion-app) that is not an overlay itself.
 */
function pageLayers(root: Element): Element[] {
  return [...root.children].filter(
    (child) =>
      !child.matches(ALL_OVERLAYS) &&
      !child.hasAttribute(FOCUS_GUARD) &&
      !UNRENDERED.has(child.tagName),
  );
}

/** `element`, or where it holds `inUse`, all in it beside that. */
function partsWithout(inUse: Element | undefined, element: Element): Element[] {
  if (!inUse || !element.contains(inUse)) {
    return [element];
  }
  return element === inUse
    ? []
    : [...element.children].flatMap((child) => partsWithout(inUse, child));
}

/** The child of `root` that is or holds `element`, if it is in `root`. */
function childOfRootHolding(root: Element, element: Element): Element | null {
  let current: Element | null = element;
  while (current && current.parentElement !== root) {
    current = current.parentElement;
  }
  return current;
}

/**
 * Names the dialog of a modal after its level-1 heading, the title in its
 * header, so a screen reader says which dialog opened; a subtitle below the
 * title is no part of the name. The dialog role sits on a wrapper inside the
 * modal's shadow root, out of reach of `aria-labelledby` from the title, and
 * Ionic reads `aria-label` of the host only before the content exists. A
 * name given at creation (`htmlAttributes`) is kept, unless the title
 * changed (`again`).
 */
export function nameDialogAfterTitle(modal: HTMLElement, again = false): void {
  const dialog = modal.shadowRoot?.querySelector('[role="dialog"]');
  if (!dialog || (!again && dialog.hasAttribute('aria-label'))) {
    return;
  }
  const title = (
    modal.querySelector('h1, [role="heading"][aria-level="1"]') ??
    modal.querySelector('ion-title')
  )?.textContent
    ?.replace(/\s+/g, ' ')
    .trim();
  if (title) {
    dialog.setAttribute('aria-label', title);
  }
}

/** Ionic calls the dialog in the shadow root of each modal a modal one. */
function callModal(overlay: HTMLElement, isModal: boolean): void {
  overlay.shadowRoot
    ?.querySelector('[aria-modal]')
    ?.setAttribute('aria-modal', String(isModal));
}

/** Title, subtitle and message of an alert, in reading order. */
const ALERT_TEXT = '.alert-title, .alert-sub-title, .alert-message';

/** Properties of an Ionic alert host that decide where Ionic puts focus. */
interface AlertHost extends HTMLElement {
  buttons?: unknown[];
  inputs?: unknown[];
}

/**
 * Ionic makes the dialog wrapper of an alert focusable, and TalkBack reads
 * text inside a focusable element only as part of that element, which has no
 * text of its own here: swiping went from the page straight to the buttons.
 * Title, subtitle and message become focusable themselves, outside the tab
 * order, so screen readers reach each one.
 *
 * An alert with a single button and nothing to fill in gets focus on that
 * button right after it opened, and a screen reader would say only "OK".
 * Focus moves on to the first text then, so the alert is read from the top.
 * Other alerts keep focus on the wrapper, which is named after the title.
 */
function exposeAlertText(alert: AlertHost): void {
  const texts = [...alert.querySelectorAll<HTMLElement>(ALERT_TEXT)].filter(
    (text) => text.textContent?.trim(),
  );
  for (const text of texts) {
    text.tabIndex = -1;
  }
  const first = texts[0];
  if (first && alert.buttons?.length === 1 && !alert.inputs?.length) {
    // After Ionic, which focuses the button once this event has run.
    setTimeout(() => first.focus());
  }
}

/**
 * Keeps assistive technology on the overlay on top.
 *
 * Ionic hides the page behind an open overlay (aria-hidden on the router
 * outlet) but leaves every other open overlay in the accessibility tree. With
 * stacked dialogs, VoiceOver and TalkBack then read the dialog underneath, for
 * example when the user touches the empty space above a sheet or has the
 * screen read from the top. This service makes everything below the topmost
 * modal overlay inert and aria-hidden: the overlays underneath and the page
 * next to them (split pane with menu, router outlet and tab bar), which Ionic
 * hides only partly and without inert.
 *
 * When the overlay on top starts to close, the layer below gets its previous
 * attribute values back, before Ionic returns focus to the element that opened
 * the overlay. The stack follows Ionic's lifecycle events and its stacking
 * order (`overlayIndex`). A mutation observer notices overlays that leave the
 * DOM without an event and restores the attributes when Ionic removes them
 * from a covered overlay, which it does whenever an overlay finishes opening.
 * Once no blocking overlay is open any more, the view container Ionic hides
 * is shown again in case Ionic has left it hidden.
 *
 * Tab past the last control of a modal or popover, or Shift+Tab before the
 * first, moves focus out of it, and only then does Ionic pull focus back to
 * the other end. Alerts, action sheets and loading messages have focusable
 * guards of their own for this; modals and popovers rely on focus landing
 * outside. With everything else inert, focus would leave the document
 * instead, and Tab could not bring it back: the overlay's host has tabindex
 * -1, which keeps the tab order from entering it from outside. So two empty
 * guards, focusable but hidden from assistive technology, sit right before
 * and after such an overlay on top.
 *
 * A sheet may end above something that stays in use below it (`SheetHost`):
 * the bar of a brew that runs. All else behind the sheet is out of reach as
 * usual, also what lies beside the bar in its dialog. Ionic does not hold the
 * focus in such a sheet, and here the dialog lets go of it, too. A third guard
 * lies between them, and from the end of the one Tab goes on to the other.
 * Neither calls itself modal then: a web view that hides all beside a modal
 * dialog would hide the other. It is the same with a dialog and a message over
 * it whose keys stay in reach (`MessageHost`), as long as that stands.
 *
 * An overlay that starts to close lets go of focus right away
 * (`releaseFocus`).
 */
@Service()
export class OverlayStackA11yService {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  /** Overlays from willPresent until didDismiss. */
  private readonly presented = new Set<OverlayHost>();
  /** Presented overlays that are closing (after willDismiss). */
  private readonly leaving = new Set<OverlayHost>();
  /** Overlays whose focus trap is switched off here. */
  private readonly untrapped = new Set<OverlayHost>();
  /** A sheet that ends above something, and the overlay with that; a dialog below a message. */
  private readonly sideBySide = new Set<OverlayHost>();
  /** Messages whose keys stay in reach, the newest one last. */
  private readonly messages = new Set<HTMLElement>();
  /** Elements made inert here, with the attribute values they had before. */
  private readonly concealed = new Map<Element, SavedAttributes>();
  private observer?: MutationObserver;
  private observedRoot?: Element;
  /** Of the page around what a sheet ends above, as long as the sheet is open. */
  private readonly around = new MutationObserver(() => this.update());
  /** Placed right before each guarded element and after the last one. */
  private readonly focusGuards = [
    this.createFocusGuard(),
    this.createFocusGuard(),
    this.createFocusGuard(),
    this.createFocusGuard(),
  ];
  private top: OverlayHost | undefined;
  /**
   * What has focus guards around it, one after the other: the overlay on top, and what stays in
   * use beside it.
   */
  private guarded: readonly HTMLElement[] = [];

  private readonly pageCoveredSource = signal(false);
  /** Whether an overlay lies over the page, until it starts to close. */
  public readonly pageCovered = this.pageCoveredSource.asReadonly();

  public start(): void {
    if (this.observer) {
      return;
    }
    this.observer = new MutationObserver((records) => {
      this.adoptForeignChanges(records);
      this.update();
    });
    for (const guard of this.focusGuards) {
      guard.addEventListener('focus', this.onFocusGuardFocus);
    }
    for (const type of LIFECYCLE_EVENTS) {
      // Capture: before listeners of the overlay itself move focus.
      this.document.addEventListener(type, this.onLifecycleEvent, true);
    }
    for (const type of [MESSAGE_COMES, MESSAGE_GOES]) {
      this.document.addEventListener(type, this.onMessage, true);
    }
    this.destroyRef.onDestroy(() => this.stop());
  }

  private stop(): void {
    for (const type of LIFECYCLE_EVENTS) {
      this.document.removeEventListener(type, this.onLifecycleEvent, true);
    }
    for (const type of [MESSAGE_COMES, MESSAGE_GOES]) {
      this.document.removeEventListener(type, this.onMessage, true);
    }
    this.observer?.disconnect();
    this.observer = undefined;
    this.observedRoot = undefined;
    this.around.disconnect();
    for (const [element, saved] of [...this.concealed]) {
      this.reveal(element, saved);
    }
    for (const guard of this.focusGuards) {
      guard.removeEventListener('focus', this.onFocusGuardFocus);
      guard.remove();
    }
    this.guarded = [];
    this.useSideBySide([]);
    for (const overlay of [...this.untrapped]) {
      this.trapFocusAgain(overlay);
    }
    this.presented.clear();
    this.leaving.clear();
    this.messages.clear();
  }

  private readonly onMessage = ({ target, type }: Event): void => {
    const message = target as HTMLElement & MessageHost;
    if (!message.isInReach) {
      return;
    }
    if (type === MESSAGE_COMES) {
      this.messages.add(message);
    } else {
      this.messages.delete(message);
    }
    this.update();
  };

  private readonly onLifecycleEvent = (event: Event): void => {
    const overlay = event.target;
    if (!(overlay instanceof HTMLElement)) {
      return;
    }
    const prefix = MODAL_OVERLAY_EVENT_PREFIXES[overlay.localName];
    if (!prefix || !event.type.startsWith(prefix)) {
      return;
    }
    const phase = event.type.slice(prefix.length);
    // Again once it is open: the title may be rendered only by then.
    if (
      overlay.localName === 'ion-modal' &&
      (phase === 'WillPresent' || phase === 'DidPresent')
    ) {
      nameDialogAfterTitle(overlay);
    }
    if (overlay.localName === 'ion-alert' && phase === 'DidPresent') {
      exposeAlertText(overlay);
    }
    switch (phase) {
      case 'WillPresent':
        this.presented.add(overlay);
        this.leaving.delete(overlay);
        this.trapFocusAgain(overlay);
        break;
      case 'WillDismiss':
        this.leaving.add(overlay);
        this.releaseFocus(overlay);
        break;
      case 'DidDismiss':
        this.presented.delete(overlay);
        this.leaving.delete(overlay);
        this.trapFocusAgain(overlay);
        break;
    }
    this.update();
  };

  /**
   * Ionic counts a closing overlay as the one on top until its animation has
   * ended, and its focus trap pulls any focus that lands outside back into
   * it. When WebKit moves focus to the sheet under a closing calendar, the
   * sheet sends it on to its drag handle, the trap pulls it back, and so on
   * until the call stack overflows. A closing overlay holds no focus anyway:
   * Ionic gives it back to the opener once it is closed.
   */
  private releaseFocus(overlay: OverlayHost): void {
    if (!overlay.classList.contains(NO_FOCUS_TRAP)) {
      overlay.classList.add(NO_FOCUS_TRAP);
      this.untrapped.add(overlay);
    }
  }

  private trapFocusAgain(overlay: OverlayHost): void {
    if (this.untrapped.delete(overlay)) {
      overlay.classList.remove(NO_FOCUS_TRAP);
    }
  }

  private update(): void {
    const root = this.document.querySelector('ion-app') ?? this.document.body;
    if (!root) {
      return;
    }
    this.observeRoot(root);
    for (const overlay of this.presented) {
      if (!overlay.isConnected) {
        this.presented.delete(overlay);
        this.leaving.delete(overlay);
        this.untrapped.delete(overlay);
      }
    }

    // Bottom to top; the sort is stable, so ties keep the order of opening.
    const stack = [...this.presented].sort(
      (a, b) => stackLevel(a) - stackLevel(b),
    );
    const top = [...stack]
      .reverse()
      .find(
        (overlay) => !this.leaving.has(overlay) && blocksWhatIsBehind(overlay),
      );
    const inUse = top?.endsAbove;
    this.top = top;
    this.observeAround(inUse, root);
    const conceal = new Set(top ? this.whatIsBehind(top, stack, root) : []);
    // A closing overlay above the top one stays as it is until it is gone.
    const unchanged: Element[] = stack.filter(
      (overlay) => this.leaving.has(overlay) && !conceal.has(overlay),
    );
    // Ionic keeps focus in overlays with a shadow root (modals, popovers) by
    // pulling it back once it has landed outside; see the class comment.
    const holdsFocus = Boolean(top?.shadowRoot);
    const message = holdsFocus ? this.newestMessage() : undefined;
    const guarded = holdsFocus ? [inUse, top, message] : [];
    this.pageCoveredSource.set(top !== undefined);

    this.write(() => {
      for (const [element, saved] of [...this.concealed]) {
        if (!conceal.has(element) && !unchanged.includes(element)) {
          this.reveal(element, saved);
        }
      }
      for (const element of conceal) {
        this.conceal(element);
      }
      if (!top) {
        this.showViewContainer(root);
      }
      this.placeFocusGuards(root, guarded);
      this.useSideBySide(
        inUse || message
          ? [top, ...stack.filter((below) => below.contains(inUse ?? null))]
          : [],
      );
    });
  }

  private newestMessage(): HTMLElement | undefined {
    return [...this.messages].reverse().find((message) => message.isConnected);
  }

  /** The page and all below `top` in the stack, but for what a sheet ends above. */
  private whatIsBehind(
    top: OverlayHost,
    stack: readonly OverlayHost[],
    root: Element,
  ): Element[] {
    const level = stack.indexOf(top);
    // The top overlay and the open ones above it that let it be used.
    const exposed = stack
      .slice(level)
      .filter((overlay) => !this.leaving.has(overlay));
    return (
      [...stack.slice(0, level), ...pageLayers(root)]
        // Never take an open overlay down with the element it sits in.
        .filter(
          (element) => !exposed.some((overlay) => element.contains(overlay)),
        )
        .flatMap((element) => partsWithout(top.endsAbove, element))
    );
  }

  /**
   * Ionic takes the view container back into the accessibility tree when the
   * last blocking overlay starts to close, and counts one that is still
   * closing as open until its animation has ended. A question answered while
   * the menu that led to it still closes is therefore never the last one, and
   * the container would stay hidden with nothing open.
   */
  private showViewContainer(root: Element): void {
    root.querySelector(VIEW_CONTAINER)?.removeAttribute('aria-hidden');
  }

  private createFocusGuard(): HTMLElement {
    const guard = this.document.createElement('div');
    guard.setAttribute(FOCUS_GUARD, '');
    guard.setAttribute('aria-hidden', 'true');
    guard.tabIndex = 0;
    // An empty box still takes focus. Fixed in the corner, out of the layout
    // of ion-app, so that taking focus never scrolls anything.
    Object.assign(guard.style, { position: 'fixed', top: '0', left: '0' });
    return guard;
  }

  /**
   * Right before each of `elements`, in the order of the root, and after the
   * last one. One that sits in another element of the root gets them around
   * that element, never inside app content. Those without a place are removed.
   */
  private placeFocusGuards(
    root: Element,
    elements: readonly (HTMLElement | undefined)[],
  ): void {
    const order = [...root.children];
    const placeOf = (element: HTMLElement) =>
      order.indexOf(childOfRootHolding(root, element));
    this.guarded = elements
      .filter((element) => root.contains(element ?? null))
      .sort((one, other) => placeOf(one) - placeOf(other));
    const anchors = this.guarded.map((element) => order[placeOf(element)]);
    for (const [index, guard] of this.focusGuards.entries()) {
      const next = anchors[index];
      const last = anchors[index - 1];
      if (next) {
        if (next.previousSibling !== guard) {
          next.before(guard);
        }
      } else if (!last) {
        guard.remove();
      } else if (last.nextSibling !== guard) {
        last.after(guard);
      }
    }
  }

  /**
   * Ionic's focus trap runs first and has moved focus into the overlay by
   * now. Should it not have, focus goes to the overlay itself rather than
   * stay on an element nobody can see.
   */
  private readonly onFocusGuardFocus = (event: FocusEvent): void => {
    const guard = event.target as HTMLElement;
    if (this.document.activeElement !== guard) {
      return;
    }
    if (this.guarded.length < 2 || !this.goOn(guard, event.relatedTarget)) {
      this.top?.focus();
    }
  };

  /**
   * From the end of the sheet to what it ends above, and from there to the
   * sheet; the same with a dialog and a message. Who comes from outside begins
   * at the first of them.
   */
  private goOn(guard: HTMLElement, from: EventTarget | null): boolean {
    const { length } = this.guarded;
    const left = this.guarded.findIndex((element) =>
      element.contains(from as Node | null),
    );
    const isForward = left < this.focusGuards.indexOf(guard);
    const next = this.guarded[(left + (isForward ? 1 : -1) + length) % length];
    return focusEdge(
      next.localName === MESSAGE ? next.shadowRoot : next,
      isForward ? 'first' : 'last',
    );
  }

  /** The focus may leave these for each other, so none of them is modal. */
  private useSideBySide(overlays: readonly OverlayHost[]): void {
    for (const overlay of this.sideBySide) {
      if (overlays.includes(overlay)) {
        continue;
      }
      this.sideBySide.delete(overlay);
      callModal(overlay, true);
      if (!this.leaving.has(overlay)) {
        this.trapFocusAgain(overlay);
      }
    }
    for (const overlay of overlays) {
      this.sideBySide.add(overlay);
      callModal(overlay, false);
      this.releaseFocus(overlay);
    }
  }

  private observeRoot(root: Element): void {
    if (this.observedRoot !== root) {
      this.observedRoot = root;
      this.observer?.observe(root, { childList: true });
    }
  }

  /** What comes to the page around `inUse` meanwhile lies behind the sheet, too. */
  private observeAround(inUse: Element | undefined, root: Element): void {
    this.around.disconnect();
    let holder = inUse?.parentElement;
    while (holder && holder !== root) {
      this.around.observe(holder, { childList: true });
      holder = holder.parentElement;
    }
  }

  /**
   * Applies a change of our own. Records taken before are someone else's and
   * are adopted; the records our change causes are dropped.
   */
  private write(change: () => void): void {
    this.adoptForeignChanges(this.observer?.takeRecords() ?? []);
    change();
    this.observer?.takeRecords();
  }

  /**
   * Somebody else changed aria-hidden or inert of a concealed element, e.g.
   * Ionic when the overlay finished opening. That value is restored later
   * instead of the one saved before.
   */
  private adoptForeignChanges(records: MutationRecord[]): void {
    for (const record of records) {
      const element = record.target as Element;
      const saved = this.concealed.get(element);
      if (record.type === 'attributes' && saved) {
        const name = record.attributeName as ConcealingAttribute;
        saved[name] = element.getAttribute(name);
      }
    }
  }

  private conceal(element: Element): void {
    if (!this.concealed.has(element)) {
      this.concealed.set(element, {
        'aria-hidden': element.getAttribute('aria-hidden'),
        inert: element.getAttribute('inert'),
      });
      this.observer?.observe(element, {
        attributes: true,
        attributeFilter: [...CONCEALING_ATTRIBUTES],
      });
    }
    if (element.getAttribute('aria-hidden') !== 'true') {
      element.setAttribute('aria-hidden', 'true');
    }
    if (!element.hasAttribute('inert')) {
      element.setAttribute('inert', '');
    }
  }

  private reveal(element: Element, saved: SavedAttributes): void {
    this.concealed.delete(element);
    for (const name of CONCEALING_ATTRIBUTES) {
      const value = saved[name];
      if (value === null) {
        element.removeAttribute(name);
      } else if (element.getAttribute(name) !== value) {
        element.setAttribute(name, value);
      }
    }
  }
}
