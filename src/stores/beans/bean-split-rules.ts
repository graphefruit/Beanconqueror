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

/**
 * The bags of the given grams and the rest of the bean. The bags get the
 * cost and green bean weight in proportion to their weight, the rest gets
 * what is left, so the sums stay those of the bean, also when the rest
 * weighs nothing.
 */
export function splitBean(
  bean: BeanAmount,
  grams: readonly number[],
): { rest: BeanAmount; bags: BeanAmount[] } {
  const weights = grams.map((gram) => +Number(gram).toFixed(1));
  const left = () => bean.weight - weights.reduce((a, b) => a + b, 0);
  // What is left is counted to one digit, which may round a finer weight up:
  // the last bag takes only what there is.
  if (left() < 0 && left() > -0.1) {
    weights[weights.length - 1] += left();
  }
  const bags = weights.map((weight) => ({
    weight: rounded(weight, 2),
    cost: rounded((bean.cost * weight) / bean.weight, 2),
    greenWeight: rounded((bean.greenWeight * weight) / bean.weight, 2),
  }));
  const sum = (key: keyof BeanAmount) =>
    bags.reduce((total, bag) => total + bag[key], 0);
  const rest: BeanAmount = {
    weight: rounded(left(), 2),
    cost: rounded(bean.cost - sum('cost'), 2),
    greenWeight: rounded(bean.greenWeight - sum('greenWeight'), 2),
  };
  return { rest, bags };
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
