import { SUGGESTION_LIMIT } from './combobox';

// Where a list of suggestions opens, and how many it shows.

/** Half as many suggestions from twice the text size on, so the list stays short enough to see the field. */
export function typeaheadLimit(textScale: number): number {
  return textScale >= 2 ? SUGGESTION_LIMIT / 2 : SUGGESTION_LIMIT;
}

/** The top and bottom of a box on the screen. */
export interface Span {
  readonly top: number;
  readonly bottom: number;
}

/** Where the list opens, and how high it may grow there. */
export interface ListPlace {
  readonly above: boolean;
  readonly room: number;
}

/**
 * The list opens below the field, unless it is higher than the room left
 * there and there is more room above: a field low on the screen, e.g. above
 * the keyboard and the Save button, shows its list above itself.
 */
export function listPlace(field: Span, view: Span, height: number): ListPlace {
  const below = view.bottom - field.bottom;
  const above = field.top - view.top;
  return height > below && above > below
    ? { above: true, room: above }
    : { above: false, room: below };
}

/**
 * The part of the screen a list of `element` can show in: the content of
 * its page between the bars, and not under the keyboard.
 */
export function visibleSpan(element: Element): Span {
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  const bottom = top + (viewport?.height ?? window.innerHeight);
  const content = element.closest('ion-content')?.getBoundingClientRect();
  return {
    top: Math.max(content?.top ?? top, top),
    bottom: Math.min(content?.bottom ?? bottom, bottom),
  };
}
