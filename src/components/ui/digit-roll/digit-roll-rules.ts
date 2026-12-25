/** One place of a number: what stood there before a step, and what stands there now. */
export interface RolledDigit {
  readonly was: string;
  readonly now: string;
}

/**
 * The places of two numbers, one under the other from their last digit; a place
 * that only one of them has is a space in the other.
 */
export function rolledDigits(from: string, to: string): RolledDigit[] {
  const length = Math.max(from.length, to.length);
  const was = from.padStart(length);
  return [...to.padStart(length)].map((now, place) => ({
    was: was[place],
    now,
  }));
}
