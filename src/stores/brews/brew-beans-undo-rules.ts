import {
  formBeansOfParts,
  partsHaveBeanWeightIn,
} from './brew-bean-form-rules';
import {
  beanPartsOfBrew,
  hasBeanParts,
  type BrewBeans,
} from './brew-bean-rules';
import type { DraftChange, DraftField, DraftValues } from './brew-draft';
import { otherBeans } from './chosen-kind-rules';

/** Entered with each weight of one of several. */
const OF_BEANS: ReadonlySet<DraftField> = new Set<DraftField>([
  'bean_type',
  'grind_weight',
  'bean_weight_in',
]);

/**
 * The beans of a brew once the last choice among several of them is taken back: only that bean
 * goes back to its place, and every weight that was typed since and every bean that was added
 * stays. Undefined where all of them come back as they were: nothing was entered since, there was
 * a single bean, or two places have become one, whose weight is that of both.
 */
export function beansWithout(
  { before: { values: before }, entered, fields }: DraftChange,
  now: Readonly<DraftValues>,
): BrewBeans | undefined {
  const { come, gone } = otherBeans(before, now);
  const isTyped = entered.some((field) => OF_BEANS.has(field));
  if (!hasBeanParts(before) || gone === undefined || !isTyped) {
    return undefined;
  }
  const isLighter = fields.some(({ field }) => OF_BEANS.has(field));
  // Where several are left the weights are told of in no field.
  if (come === undefined && !isLighter && !hasBeanParts(now)) {
    return undefined;
  }
  const old = beanPartsOfBrew(before);
  const at = old.findIndex(({ bean }) => bean === gone);
  const parts = beanPartsOfBrew(now);
  const back =
    come === undefined
      ? [...parts.slice(0, at), old[at], ...parts.slice(at)]
      : parts.map((part) =>
          part.bean === come ? { ...part, bean: gone } : part,
        );
  const isWeighedTwice = partsHaveBeanWeightIn(old);
  const beans = formBeansOfParts(
    back.map(({ bean, grind_weight, bean_weight_in }) => ({
      bean,
      grind_weight,
      ...(isWeighedTwice && { bean_weight_in: bean_weight_in ?? 0 }),
    })),
  );
  return { bean_parts: undefined, ...beans };
}

/** Whether a bean that is added now leaves the swap before it as what can be taken back. */
export function keepsSwap(
  before: Readonly<DraftValues>,
  now: Readonly<DraftValues>,
  added: string,
): boolean {
  const { come, gone } = otherBeans(before, now);
  return come !== undefined && gone !== undefined && added !== gone;
}
