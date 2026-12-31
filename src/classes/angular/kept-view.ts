import { linkedSignal, untracked, type Signal } from '@angular/core';

import { keptParts } from '../../stores/core/kept-parts';

/**
 * Data for the parts of a screen, of which only what has changed is new: an input that stays the
 * same draws nothing. As long as `isHeld` it stands still and is not even worked out, as for a
 * screen that is covered.
 */
export function keptView<T>(
  build: () => T,
  isHeld: () => boolean = () => false,
): Signal<T> {
  return linkedSignal<{ readonly now?: T }, T>({
    source: () => (isHeld() ? {} : { now: build() }),
    computation: (source, before) => {
      if ('now' in source) {
        return keptParts(before?.value, source.now);
      }
      return before ? before.value : untracked(build);
    },
  }).asReadonly();
}
