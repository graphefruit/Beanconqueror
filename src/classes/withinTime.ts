/** The time a work was given is over. */
export class TimeLimitError extends Error {}

/**
 * What `work` resolves with, or a rejection with a TimeLimitError once `ms`
 * are over. Nobody waits for the work any longer then; it goes on by itself.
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
        timer = setTimeout(() => reject(new TimeLimitError(message)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
