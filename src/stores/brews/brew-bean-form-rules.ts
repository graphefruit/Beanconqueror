import type { BrewFieldKey } from '../../brew-session/rules/brewFieldLayout';
import { IBrewBeanPart } from '../../interfaces/brew/iBrewBeanPart';
import {
  beanPartsOfBrew,
  BrewBeans,
  hasBeanParts,
  normalizeBeanParts,
} from './brew-bean-rules';

/**
 * How the brew form edits the beans of a brew made with more than one. From
 * two beans on the parts are all the form edits; it writes the first bean and
 * the totals into the brew at once, so ratio, graph and calculators see the
 * whole dose while the user types.
 */

export type BeanPartWeight = 'grind_weight' | 'bean_weight_in';

function round(grams: number): number {
  return Math.round(grams * 100) / 100;
}

function weight(value: unknown): number {
  const grams = typeof value === 'string' ? gramsOfText(value) : value;
  return typeof grams === 'number' && Number.isFinite(grams) && grams > 0
    ? grams
    : 0;
}

/**
 * The grams typed into a field, with a decimal comma or point; 0 for an
 * empty field or anything else than a positive number.
 */
export function gramsOfText(text: string | number | null | undefined): number {
  const grams =
    typeof text === 'number'
      ? text
      : parseFloat(String(text ?? '').replace(/,/g, '.'));
  return Number.isFinite(grams) && grams > 0 ? round(grams) : 0;
}

/**
 * The parts once a second bean is used: the bean so far with its dose, then
 * the added bean without one. With `withBeanWeightIn` every part has a bean
 * weight, so none of the weight entered so far goes missing.
 */
export function startBeanParts(
  brew: {
    readonly bean?: unknown;
    readonly grind_weight?: unknown;
    readonly bean_weight_in?: unknown;
  },
  added: string,
  withBeanWeightIn: boolean,
): IBrewBeanPart[] {
  const first: IBrewBeanPart = {
    bean: typeof brew.bean === 'string' ? brew.bean : '',
    grind_weight: weight(brew.grind_weight),
  };
  const second: IBrewBeanPart = { bean: added, grind_weight: 0 };
  const beanWeightIn = weight(brew.bean_weight_in);
  if (withBeanWeightIn || beanWeightIn > 0) {
    first.bean_weight_in = beanWeightIn;
    second.bean_weight_in = 0;
  }
  return [first, second];
}

/** Whether the parts have a weight of the beans before grinding. */
export function partsHaveBeanWeightIn(
  parts: readonly IBrewBeanPart[] | undefined,
): boolean {
  return (parts ?? []).some((_part) => _part.bean_weight_in !== undefined);
}

/** The parts with another bean at the end, without a dose yet. */
export function withAddedPart(
  parts: readonly IBrewBeanPart[],
  bean: string,
): IBrewBeanPart[] {
  const added: IBrewBeanPart = { bean, grind_weight: 0 };
  if (partsHaveBeanWeightIn(parts)) {
    added.bean_weight_in = 0;
  }
  return [...parts.map((_part) => ({ ..._part })), added];
}

/** The parts with the bean of part `index` changed. */
export function withPartBean(
  parts: readonly IBrewBeanPart[],
  index: number,
  bean: string,
): IBrewBeanPart[] {
  return parts.map((_part, _i) =>
    _i === index ? { ..._part, bean } : { ..._part },
  );
}

/** The parts with a weight of part `index` changed. */
export function withPartWeight(
  parts: readonly IBrewBeanPart[],
  index: number,
  key: BeanPartWeight,
  grams: number,
): IBrewBeanPart[] {
  return parts.map((_part, _i) =>
    _i === index ? { ..._part, [key]: weight(grams) } : { ..._part },
  );
}

/** The parts without part `index`. */
export function withoutPart(
  parts: readonly IBrewBeanPart[],
  index: number,
): IBrewBeanPart[] {
  return parts
    .filter((_part, _i) => _i !== index)
    .map((_part) => ({ ..._part }));
}

/**
 * What the form holds while the parts are edited: the first part as the
 * bean, the sums as the totals, in the order the user sees. With one part
 * left it is a single bean again, with that part's dose.
 */
export function formBeansOfParts(parts: readonly IBrewBeanPart[]): BrewBeans {
  const sum = (_key: BeanPartWeight) =>
    round(parts.reduce((_s, _part) => _s + weight(_part[_key]), 0));
  const beans: BrewBeans = {
    bean: parts[0]?.bean ?? '',
    grind_weight: sum('grind_weight'),
    bean_weight_in: sum('bean_weight_in'),
  };
  if (parts.length >= 2) {
    beans.bean_parts = parts.map((_part) => ({ ..._part }));
  }
  return beans;
}

/**
 * Writes `beans` into the brew of a form; without parts the field is
 * removed, so a single bean is stored exactly as before.
 */
export function writeBrewBeans(brew: BrewBeans, beans: BrewBeans): void {
  brew.bean = beans.bean;
  brew.grind_weight = beans.grind_weight;
  brew.bean_weight_in = beans.bean_weight_in;
  if (beans.bean_parts && beans.bean_parts.length >= 2) {
    brew.bean_parts = beans.bean_parts.map((_part) => ({ ..._part }));
  } else {
    delete brew.bean_parts;
  }
}

/**
 * Makes the stored parts of a brew opened in a form match how every reader
 * sees them: a version without parts may have changed the bean or the dose
 * and kept the old parts, and then `bean` and the totals win.
 */
export function reconcileFormBeans(brew: BrewBeans): void {
  if (hasBeanParts(brew)) {
    writeBrewBeans(brew, formBeansOfParts(beanPartsOfBrew(brew)));
  }
}

/**
 * Writes what a brew with parts is saved with: one part per bean, the first
 * real bean first, the totals as their sums. The parts are read as every
 * reader reads them, so they never overwrite `bean` or the totals. A brew
 * without parts is saved as it is.
 */
export function writeBeansToSave(brew: BrewBeans): void {
  if (Array.isArray(brew.bean_parts)) {
    writeBrewBeans(brew, normalizeBeanParts(beanPartsOfBrew(brew)));
  }
}

/**
 * The field of the section before brewing where the parts are edited: the
 * bean, or the first weight shown when the bean is hidden, so a brew with
 * several beans keeps its parts editable. Undefined when none is shown.
 */
export function beanPartsPlace(
  fields: readonly BrewFieldKey[],
): 'bean_type' | 'grind_weight' | 'bean_weight_in' | undefined {
  for (const field of [
    'bean_type',
    'grind_weight',
    'bean_weight_in',
  ] as const) {
    if (fields.includes(field)) {
      return field;
    }
  }
  return undefined;
}
