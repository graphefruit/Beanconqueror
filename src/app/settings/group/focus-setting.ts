/**
 * What takes focus, also inside the shadow root of an Ionic control; of a radio
 * group the one Tab reaches.
 */
const FOCUSABLE =
  ':is(button, input, select, textarea, [tabindex]):not([tabindex="-1"])';

/** Marks the row a jump led to (_bq-blocks.scss); pulses only with motion. */
export const JUMP_TARGET_CLASS = 'bq-jump-target';

/** How long the row a jump led to stays marked. */
export const JUMP_MARK_MS = 3000;

interface Focusable extends HTMLElement {
  setFocus?: () => Promise<void>;
  /** Ionic: resolves once the control has rendered and can take focus. */
  componentOnReady?: () => Promise<unknown>;
  /** Ionic text fields: resolves with the native field once it exists. */
  getInputElement?: () => Promise<HTMLElement>;
}

/** Frames to wait for a group that is just being shown (about a second). */
const SHOWN_WITHIN_FRAMES = 60;

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function shown(element: HTMLElement): boolean {
  return (
    element.getClientRects().length > 0 &&
    getComputedStyle(element).visibility === 'visible'
  );
}

/**
 * Waits until `element` is shown, a few frames at most. Ionic hides its
 * controls until they have rendered, and a hidden element takes no focus:
 * content shown in place, e.g. beside the hub, has no page transition that
 * would cover that time.
 */
export async function whenShown(element: HTMLElement): Promise<void> {
  for (let frame = 0; frame < SHOWN_WITHIN_FRAMES && !shown(element); frame++) {
    await nextFrame();
  }
}

/**
 * Scrolls `control` to the middle of the page. One higher than the page, e.g. a switch with
 * its explanation at large text, would reach under the head then: its row starts the page.
 */
function reveal(control: HTMLElement): void {
  const page = control.closest('ion-content');
  if (page && control.offsetHeight > page.clientHeight) {
    (control.closest('ion-item') ?? control).scrollIntoView({ block: 'start' });
  } else {
    control.scrollIntoView({ block: 'center' });
  }
}

/**
 * Scrolls `control` into view and puts focus on it, or on what takes focus
 * inside it, e.g. the button of an `ion-item button`, once it is shown.
 */
export async function focusControl(control: Focusable): Promise<void> {
  await control.componentOnReady?.();
  await whenShown(control);
  reveal(control);
  if (typeof control.getInputElement === 'function') {
    // In the Android WebView a text field just rendered did not take the
    // focus from setFocus, so its native field is offered it each frame.
    const field = await control.getInputElement();
    for (let frame = 0; frame < SHOWN_WITHIN_FRAMES; frame++) {
      field.focus({ preventScroll: true });
      if (document.activeElement === field) {
        return;
      }
      await nextFrame();
    }
    return;
  }
  if (typeof control.setFocus === 'function') {
    await control.setFocus();
    return;
  }
  const target = control.matches(FOCUSABLE)
    ? control
    : (control.shadowRoot?.querySelector<HTMLElement>(FOCUSABLE) ??
      control.querySelector<HTMLElement>(FOCUSABLE) ??
      control);
  target.focus({ preventScroll: true });
}

/**
 * Scrolls the control of setting `id` (its element id is the registry id)
 * into view, opens the folded part that holds it, puts focus on it and marks
 * its row for a moment. A group just being shown gets a few frames to render.
 * Returns the control, or undefined when the page has none, e.g. a row hidden
 * by the switch above it.
 */
export async function focusSetting(
  root: ParentNode,
  id: string,
): Promise<HTMLElement | undefined> {
  const selector = `[id="${CSS.escape(id)}"]`;
  let control = root.querySelector<Focusable>(selector);
  for (let frame = 0; !control && frame < SHOWN_WITHIN_FRAMES; frame++) {
    await nextFrame();
    control = root.querySelector<Focusable>(selector);
  }
  if (!control) {
    return undefined;
  }
  const accordion = control.closest('ion-accordion');
  const accordionGroup = accordion?.closest('ion-accordion-group');
  if (accordion && accordionGroup) {
    accordionGroup.value = accordion.value;
  }
  await focusControl(control);
  const row = control.closest<HTMLElement>('ion-item') ?? control;
  row.classList.add(JUMP_TARGET_CLASS);
  setTimeout(() => row.classList.remove(JUMP_TARGET_CLASS), JUMP_MARK_MS);
  return control;
}
