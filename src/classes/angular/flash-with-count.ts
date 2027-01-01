import { linkedSignal, type Signal, type WritableSignal } from '@angular/core';

/**
 * Whether a number is to flash: with each further `count`, but not with the one that it was drawn
 * with, as that one has flashed where it came. Whoever draws it sets it to false once the movement
 * is over.
 */
export function flashWithCount(
  count: Signal<number | undefined>,
): WritableSignal<boolean> {
  return linkedSignal<number | undefined, boolean>({
    source: count,
    computation: (now, before) => before !== undefined && now !== undefined,
  });
}
