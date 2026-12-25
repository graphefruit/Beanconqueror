/** One place of a number: what stood there before a step, and what stands there now. */
export interface RolledDigit {
  /** '' for a place that is new. */
  readonly was: string;
  /** '' for a place that goes, or for all that go beside each other. */
  readonly now: string;
}

/** A number up to its first sign, "14", and from that on, ",5". */
function partsOf(number: string): readonly [string, string] {
  const [whole] = /^[^.,]*/.exec(number);
  return [whole, number.slice(whole.length)];
}

function gone(was: string): RolledDigit[] {
  return was === '' ? [] : [{ was, now: '' }];
}

/**
 * The places of two numbers, one under the other: whole numbers from their last digit, what
 * follows the sign from that on. So "14,5" and "15" share their 1.
 */
export function rolledDigits(from: string, to: string): RolledDigit[] {
  const [wholeWas, restWas] = partsOf(from);
  const [whole, rest] = partsOf(to);
  const before = wholeWas.length - whole.length;
  return [
    ...gone(wholeWas.slice(0, Math.max(0, before))),
    ...[...whole].map((now, at) => ({ was: wholeWas[at + before] ?? '', now })),
    ...[...rest].map((now, at) => ({ was: restWas[at] ?? '', now })),
    ...gone(restWas.slice(rest.length)),
  ];
}
