import { effect, untracked } from '@angular/core';

/**
 * Leaves a page or dialog once the entry it showed is gone: deleted here or
 * on another device. Before the entry was shown once, nothing happens, so a
 * page still loading does not close. Call in an injection context.
 */
export function closeWhenGone(
  present: () => unknown,
  leave: () => unknown,
): void {
  let shown = false;
  effect(() => {
    if (present()) {
      shown = true;
    } else if (shown) {
      untracked(() => void leave());
    }
  });
}
