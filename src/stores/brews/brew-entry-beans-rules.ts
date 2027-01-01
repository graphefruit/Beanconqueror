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
import type { BrewDraft } from './brew-draft';
import { enterValue, type ChosenBeans } from './brew-draft-change-rules';

/**
 * The beans of a brew in its form, as pure functions of its draft: one more, another one in a
 * place, one less, and the weights of one. The first bean leads, as the grind size goes by it.
 */

/** Other beans as a choice, with what follows it, see `chooseBean()`. */
export type ChooseBeans = (beans: ChosenBeans) => BrewDraft;

/** One bean more, which has no dose yet; the dose so far is that of the bean before. */
export function withAnotherBean(
  draft: BrewDraft,
  bean: string,
  showsBeanWeight: boolean,
): BrewDraft {
  const { values } = draft;
  const parts = hasBeanParts(values)
    ? withAddedPart(beanPartsOfBrew(values), bean)
    : startBeanParts(values, bean, showsBeanWeight);
  return withBeans(draft, eachOnce(parts));
}

/** Another bean in the place of one, with the weights of that: only the first one is a choice. */
export function withBeanAt(
  draft: BrewDraft,
  at: number,
  bean: string,
  choose: ChooseBeans,
): BrewDraft {
  if (!hasBeanParts(draft.values)) {
    return choose({ bean });
  }
  const parts = withPartBean(beanPartsOfBrew(draft.values), at, bean);
  const beans = eachOnce(parts);
  return beans.bean === draft.values.bean
    ? withBeans(draft, beans)
    : choose(beans);
}

/**
 * One bean less; the last but one leaves a single bean with its own dose. Whichever it is, its
 * dose goes, so there is something to tell of and to take back.
 */
export function withoutBean(
  draft: BrewDraft,
  at: number,
  choose: ChooseBeans,
): BrewDraft {
  return hasBeanParts(draft.values)
    ? choose(eachOnce(withoutPart(beanPartsOfBrew(draft.values), at)))
    : draft;
}

export function withBeanWeight(
  draft: BrewDraft,
  at: number,
  key: BeanPartWeight,
  grams: number,
): BrewDraft {
  const parts = withPartWeight(beanPartsOfBrew(draft.values), at, key, grams);
  return withBeans(draft, eachOnce(parts));
}

/** A bean that is there twice is one with both weights, as everybody reads a brew so. */
function eachOnce(parts: readonly BrewBeanPart[]): BrewBeans {
  const beans = formBeansOfParts(parts);
  const isTwice = new Set(parts.map(({ bean }) => bean)).size < parts.length;
  return isTwice ? formBeansOfParts(beanPartsOfBrew(beans)) : beans;
}

/** Entered like anything else, as nothing follows them. */
function withBeans(
  draft: BrewDraft,
  { bean, bean_parts, grind_weight, bean_weight_in }: BrewBeans,
): BrewDraft {
  return Object.entries({ grind_weight, bean_weight_in }).reduce(
    (weighed, [key, grams]) =>
      enterValue(weighed, key as BeanPartWeight, { [key]: grams }, 'own'),
    enterValue(draft, 'bean_type', { bean, bean_parts }, 'own'),
  );
}
