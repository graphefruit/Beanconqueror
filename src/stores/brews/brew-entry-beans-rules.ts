import {
  BeanPartWeight,
  formBeansOfParts,
  startBeanParts,
  withAddedPart,
  withoutPart,
  withPartBean,
  withPartWeight,
} from './brew-bean-form-rules';
import {
  beanPartsOfBrew,
  hasBeanParts,
  type BrewBeanPart,
  type BrewBeans,
} from './brew-bean-rules';
import type { DraftValues } from './brew-draft';
import { BrewDraft } from './brew-draft';
import { enterValue } from './brew-draft-change-rules';

/**
 * The beans of a brew in its form, as pure functions of its draft: one more, another one in a
 * place, one less, and the weights of one. The first bean leads, as the grind size goes by it.
 */

/** Another first bean with what follows it, see `chooseBean()`. */
export type ChooseFirst = (
  beans: Pick<DraftValues, 'bean' | 'bean_parts'>,
) => BrewDraft;

/** One bean more, which has no dose yet; the dose so far is that of the bean before. */
export function withAnotherBean(
  draft: BrewDraft,
  bean: string,
  showsBeanWeight: boolean,
): BrewDraft {
  const { values } = draft;
  return withParts(
    draft,
    hasBeanParts(values)
      ? withAddedPart(beanPartsOfBrew(values), bean)
      : startBeanParts(values, bean, showsBeanWeight),
  );
}

/** Another bean in the place of one, with the weights of that. */
export function withBeanAt(
  draft: BrewDraft,
  at: number,
  bean: string,
  chooseFirst: ChooseFirst,
): BrewDraft {
  return hasBeanParts(draft.values)
    ? withParts(
        draft,
        withPartBean(beanPartsOfBrew(draft.values), at, bean),
        chooseFirst,
      )
    : chooseFirst({ bean });
}

/** One bean less; the last but one leaves a single bean with its own dose. */
export function withoutBean(
  draft: BrewDraft,
  at: number,
  chooseFirst: ChooseFirst,
): BrewDraft {
  return hasBeanParts(draft.values)
    ? withParts(
        draft,
        withoutPart(beanPartsOfBrew(draft.values), at),
        chooseFirst,
      )
    : draft;
}

export function withBeanWeight(
  draft: BrewDraft,
  at: number,
  key: BeanPartWeight,
  grams: number,
): BrewDraft {
  return withParts(
    draft,
    withPartWeight(beanPartsOfBrew(draft.values), at, key, grams),
  );
}

/** A bean that is there twice is one with both weights, as everybody reads a brew so. */
function eachOnce(parts: readonly BrewBeanPart[]): BrewBeans {
  const beans = formBeansOfParts(parts);
  const isTwice = new Set(parts.map(({ bean }) => bean)).size < parts.length;
  return isTwice ? formBeansOfParts(beanPartsOfBrew(beans)) : beans;
}

function withParts(
  draft: BrewDraft,
  parts: readonly BrewBeanPart[],
  chooseFirst?: ChooseFirst,
): BrewDraft {
  const { bean, bean_parts, grind_weight, bean_weight_in } = eachOnce(parts);
  const beans = { bean, bean_parts };
  const next =
    chooseFirst && bean !== draft.values.bean
      ? chooseFirst(beans)
      : enterValue(draft, 'bean_type', beans, 'own');
  return Object.entries({ grind_weight, bean_weight_in }).reduce(
    (weighed, [key, grams]) =>
      enterValue(weighed, key as BeanPartWeight, { [key]: grams }, 'own'),
    next,
  );
}
