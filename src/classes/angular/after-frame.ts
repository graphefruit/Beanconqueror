import { DestroyRef } from '@angular/core';

/**
 * Runs `then` in a task after the next frame: a timeout alone may run before
 * the frame is painted. Nothing runs once `destroyRef` is destroyed.
 */
export function afterFrame(then: () => void, destroyRef?: DestroyRef): void {
  let task: ReturnType<typeof setTimeout> | undefined;
  const frame = requestAnimationFrame(() => {
    task = setTimeout(() => {
      stop?.();
      then();
    });
  });
  const stop = destroyRef?.onDestroy(() => {
    cancelAnimationFrame(frame);
    clearTimeout(task);
  });
}
