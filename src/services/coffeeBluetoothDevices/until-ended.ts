/** Resolves as soon as `ended` is aborted, also where it is already. */
export function endOf(ended: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (ended.aborted) {
      resolve();
    } else {
      ended.addEventListener('abort', () => resolve(), { once: true });
    }
  });
}

/** Resolves after `ms`, or as soon as `ended` is aborted. */
export function pauseUnlessEnded(
  ms: number,
  ended: AbortSignal,
): Promise<void> {
  return new Promise((resolve) => {
    if (ended.aborted || ms <= 0) {
      resolve();
      return;
    }
    const done = () => {
      clearTimeout(timer);
      ended.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    ended.addEventListener('abort', done);
  });
}
