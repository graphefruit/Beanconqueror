import type { IonInput } from '@ionic/angular';

// What a field with suggestions shares with the older suggestion list, apart
// from the component, so that list does not load the component.

/** The most suggestions shown at once. */
export const SUGGESTION_LIMIT = 8;

/** The option an arrow key moves to; the list wraps around, and none active starts at an end. */
export function nextActive(
  active: number,
  count: number,
  step: 1 | -1,
): number {
  if (active < 0) {
    return step > 0 ? 0 : count - 1;
  }
  return (active + step + count) % count;
}

/** A native text field: a line, or a text that wraps. */
export type TextField = HTMLInputElement | HTMLTextAreaElement;

/**
 * The native field of a combobox: the field of `ionInput`, else the first
 * input or text area in `container`.
 */
export async function comboboxField(
  container: HTMLElement,
  ionInput: IonInput | undefined,
): Promise<TextField | undefined> {
  return ionInput
    ? customElements
        .whenDefined('ion-input')
        .then(() => ionInput.getInputElement())
    : (container.querySelector<TextField>('input, textarea') ?? undefined);
}

/**
 * Marks a field as a combobox for a list. ion-input copies ARIA attributes to
 * its native field only once, so they are set on the native field itself.
 */
export function markCombobox(field: HTMLElement): void {
  field.setAttribute('role', 'combobox');
  field.setAttribute('aria-autocomplete', 'list');
}

/** Tells screen readers whether the list is open and which option is active. */
export function showComboboxState(
  field: HTMLElement,
  listId: string,
  open: boolean,
  activeId: string | null,
): void {
  field.setAttribute('aria-expanded', String(open));
  setOrRemove(field, 'aria-controls', open ? listId : null);
  setOrRemove(field, 'aria-activedescendant', activeId);
}

/** What the keys of an open list do. */
export interface ComboboxKeys {
  move(next: number): void;
  pick(index: number): void;
  close(): void;
}

/**
 * Arrow keys move through the `count` options, Enter picks the active one,
 * Escape closes the list but not the dialog the field is in. Other keys and
 * the keys of a closed list are left alone.
 */
export function comboboxKeydown(
  event: KeyboardEvent,
  active: number,
  count: number,
  keys: ComboboxKeys,
): void {
  if (count === 0) {
    return;
  }
  switch (event.key) {
    case 'ArrowDown':
    case 'ArrowUp':
      event.preventDefault();
      keys.move(nextActive(active, count, event.key === 'ArrowDown' ? 1 : -1));
      break;
    case 'Enter':
      if (active >= 0) {
        event.preventDefault();
        keys.pick(active);
      }
      break;
    case 'Escape':
      event.preventDefault();
      event.stopPropagation();
      keys.close();
      break;
  }
}

/** Scrolls the option `id` inside `container` into view. */
export function showOption(container: Element, id: string): void {
  container.querySelector(`#${id}`)?.scrollIntoView?.({ block: 'nearest' });
}

/**
 * The options take no focus: the keyboard stays in the field, which points
 * to the active option. So a tap is found from its target.
 */
export function tappedOptionId(event: Event): string | undefined {
  return (event.target as Element | null)?.closest?.('[role="option"]')?.id;
}

function setOrRemove(
  element: HTMLElement,
  name: string,
  value: string | null,
): void {
  if (value === null) {
    element.removeAttribute(name);
  } else {
    element.setAttribute(name, value);
  }
}
