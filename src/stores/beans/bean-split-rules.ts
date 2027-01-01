/**
 * Rules for taking bags out of a bean when it is frozen or unfrozen in
 * parts, as pure functions.
 */

/** What is shared between a bean and the bags taken from it. */
export interface BeanAmount {
  readonly weight: number;
  readonly cost: number;
  readonly greenWeight: number;
}

/** Old entries may hold no number here; such a value counts as 0. */
function rounded(value: number, digits: number): number {
  const number = Number(value);
  return Number.isFinite(number) ? +number.toFixed(digits) : 0;
}

/** Keeps what was weighed and drops only the noise of a floating point sum. */
const WEIGHT_DIGITS = 6;

/**
 * The bags of the given grams and the rest of the bean. The bags get the
 * cost and green bean weight in proportion to their weight, the rest gets
 * what is left, never less than nothing, so the sums stay those of the bean,
 * also when the rest weighs nothing. `usedUp` are the grams there were for
 * bags that take all of them: counted to one digit they may differ by a
 * trace, which the last bag takes or leaves.
 */
export function splitBean(
  bean: BeanAmount,
  grams: readonly number[],
  usedUp?: number,
): { rest: BeanAmount; bags: BeanAmount[] } {
  const weights = grams.map((gram) => +Number(gram).toFixed(1));
  const sum = () => weights.reduce((a, b) => a + b, 0);
  const trace = (usedUp ?? Math.min(bean.weight, sum())) - sum();
  if (weights.length > 0 && Math.abs(trace) < 0.1) {
    weights[weights.length - 1] += trace;
  }
  const shared = (total: number) => {
    let left = rounded(total, 2);
    const shares = weights.map((weight) => {
      const share = Math.min(rounded((total * weight) / bean.weight, 2), left);
      left = rounded(left - share, 2);
      return share;
    });
    return { shares, left };
  };
  const cost = shared(bean.cost);
  const greenWeight = shared(bean.greenWeight);
  return {
    rest: {
      weight: rounded(bean.weight - sum(), WEIGHT_DIGITS),
      cost: cost.left,
      greenWeight: greenWeight.left,
    },
    bags: weights.map((weight, index) => ({
      weight: rounded(weight, WEIGHT_DIGITS),
      cost: cost.shares[index],
      greenWeight: greenWeight.shares[index],
    })),
  };
}

/**
 * How many bags of the given grams are added at once, and what is left of
 * the bean afterwards: at least one bag, then more while a whole one still
 * fits into what is left.
 */
export function bagsUpTo(
  leftOver: number,
  frozen: number,
  grams: number,
): { count: number; left: number } {
  let count = 0;
  let left = rounded(leftOver - frozen, 1);
  if (!(grams > 0)) {
    return { count, left };
  }
  do {
    count++;
    frozen += grams;
    left = rounded(leftOver - frozen, 1);
  } while (left >= grams);
  return { count, left };
}
