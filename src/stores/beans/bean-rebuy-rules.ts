import moment from 'moment';

import { IBean } from '../../interfaces/bean/iBean';
import { IBeanParameter } from '../../interfaces/parameter/iBeanParameter';
import { DeepReadonly } from '../core/read-only';
import { beanFieldInForm } from './bean-field-rows-rules';
import { hasSortInformation } from './bean-form-rules';
import { originSummary } from './bean-origin-rules';
import { newBeanStart, rebuyTemplate, storedText } from './bean-page-rules';
import { bagOf, packsOf } from './pack-group-rules';

/** What buying a bag again starts from. */

type StoredBean = DeepReadonly<IBean>;

export interface Rebuy {
  /** The bean the values come from, and whose bag the new one joins. */
  readonly from: string;
  readonly start: Partial<IBean>;
  /** The photos of that bean, which the new bag gets copies of. */
  readonly photos: readonly string[];
  /** How many bags of the coffee there are, with which the new one shares a card. */
  readonly others: number;
}

/** When a bag was roasted, else bought, else recorded. */
function timeOf({ roastingDate, buyDate, config }: StoredBean): number {
  const day = moment(roastingDate || buyDate || undefined).valueOf();
  return (roastingDate || buyDate) && !Number.isNaN(day)
    ? day
    : (config.unix_timestamp || 0) * 1000;
}

/**
 * The values of the latest bag of the coffee `uuid` belongs to, without what
 * is that bag's alone (`rebuyTemplate`). Weight and cost are those of the
 * latest bag never split, as a portion holds only its share; empty where each
 * was. Undefined when the bean is gone.
 */
export function rebuyOf(
  beans: readonly StoredBean[],
  uuid: string,
): Rebuy | undefined {
  const bags = packsOf(beans, uuid) ?? [bagOf(beans, uuid)];
  const latestFirst = bags.flat().sort((a, b) => timeOf(b) - timeOf(a));
  const [latest] = latestFirst;
  if (!latest) {
    return undefined;
  }
  const whole = latestFirst.find((bean) => !bean.frozenGroupId);
  return {
    from: latest.config.uuid,
    start: newBeanStart({
      ...rebuyTemplate(latest),
      weight: whole?.weight,
      cost: whole?.cost,
    }),
    photos: latest.attachments ?? [],
    others: bags.length,
  };
}

/** The origins of a bean that hold anything, each by its values: "Kenia · SL28". */
export function originsText(bean: DeepReadonly<Partial<IBean>>): string[] {
  return (bean.bean_information ?? [])
    .filter((origin) => !!origin && hasSortInformation(origin))
    .map(originSummary);
}

/** The place of the first origin that holds anything, 0 where none does. */
export function shownOrigin(bean: DeepReadonly<Partial<IBean>>): number {
  return Math.max(
    0,
    (bean.bean_information ?? []).findIndex(
      (origin) => !!origin && hasSortInformation(origin),
    ),
  );
}

/** The values taken over, in the order of their fields; only those the form shows. */
export function carriedText(
  bean: DeepReadonly<Partial<IBean>>,
  set: Readonly<IBeanParameter>,
  words: { readonly type: string; readonly degree: string },
): string[] {
  const shown = (key: Parameters<typeof beanFieldInForm>[1], text: unknown) =>
    beanFieldInForm(set, key) ? storedText(text).trim() : '';
  const origins = originsText(bean);
  const origin = bean.bean_information?.[shownOrigin(bean)];
  return [
    storedText(bean.roaster).trim(),
    shown('bean_roasting_type', words.type),
    shown('roast_range', words.degree),
    ...(origins.length > 1
      ? origins.map((text) => shown('bean_information', text))
      : [
          shown('country', origin?.country),
          shown('processing', origin?.processing),
        ]),
    shown('aromatics', bean.aromatics),
  ].filter((text) => text !== '');
}
