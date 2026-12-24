/** The time a work was given is over. */
export class TimeLimitError extends Error {}

/** Counted one by one, see withinTime(). */
const SECOND_MS = 1_000;

/**
 * What `work` resolves with, or a rejection with a TimeLimitError once `ms`
 * are over. Nobody waits for the work any longer then; it goes on by itself.
 * Only the time the app runs counts: while the system pauses it, the work
 * stands still as well, and a single timer would be overdue at once after.
 */
export async function withinTime<T>(
  work: Promise<T>,
  ms: number,
  message: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_resolve, reject) => {
        const wait = (left: number) => {
          timer = setTimeout(
            () =>
              left > SECOND_MS
                ? wait(left - SECOND_MS)
                : reject(new TimeLimitError(message)),
            Math.min(left, SECOND_MS),
          );
        };
        wait(ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
