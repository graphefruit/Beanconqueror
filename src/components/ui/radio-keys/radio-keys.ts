import { ElementRef } from '@angular/core';

const STEPS: Readonly<Record<string, number>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

export interface RadioKeys {
  /** Home and End go to the first and the last option. */
  readonly homeEnd?: boolean;
  /** Up and down move as well as left and right; true by default. */
  readonly upDown?: boolean;
  /** Left and right swap in right-to-left text; true by default. */
  readonly rtl?: boolean;
}

/**
 * The option an arrow key moves a group of options to from option `at` of
 * `count`, round at the ends; undefined for any other key. Left and right
 * follow the direction of the text, as in a native radio group.
 */
export function radioKeyTarget(
  event: KeyboardEvent,
  at: number,
  count: number,
  { homeEnd = false, upDown = true, rtl = true }: RadioKeys = {},
): number | undefined {
  if (count === 0) {
    return undefined;
  }
  if (homeEnd && (event.key === 'Home' || event.key === 'End')) {
    return event.key === 'Home' ? 0 : count - 1;
  }
  const step = arrowStep(event, upDown, rtl);
  return step === undefined
    ? undefined
    : (((at + step) % count) + count) % count;
}

/**
 * Whether an arrow key goes on (1) or back (-1), left and right swapped in right-to-left
 * text; undefined for any other key.
 */
export function arrowStep(
  event: KeyboardEvent,
  upDown = true,
  swap = true,
): number | undefined {
  const sideways = event.key === 'ArrowRight' || event.key === 'ArrowLeft';
  const step = sideways || upDown ? STEPS[event.key] : undefined;
  const rtl =
    swap &&
    sideways &&
    event.target instanceof Element &&
    getComputedStyle(event.target).direction === 'rtl';
  return rtl ? -step : step;
}

/** The value Tab reaches in a radio group: the chosen one, else the first. */
export function radioTabStop<V>(
  values: readonly V[],
  chosen: V | null | undefined,
): V | undefined {
  return (values as readonly unknown[]).includes(chosen) ? chosen : values[0];
}

/**
 * Chooses the option an arrow key moves to and focuses it, as a native
 * radio group does; other keys are left to the page.
 */
export function chooseByKey<V>(
  event: KeyboardEvent,
  at: number,
  values: readonly V[],
  choose: (value: V) => void,
  buttons: readonly ElementRef<HTMLElement>[],
): void {
  const next = radioKeyTarget(event, at, values.length);
  if (next === undefined) {
    return;
  }
  event.preventDefault();
  choose(values[next]);
  buttons[next]?.nativeElement.focus();
}
