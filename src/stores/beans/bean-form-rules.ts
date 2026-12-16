import moment from 'moment';

import { BEAN_FREEZING_STORAGE_ENUM } from '../../enums/beans/beanFreezingStorage';
import { BEAN_MIX_ENUM } from '../../enums/beans/mix';
import { IBean } from '../../interfaces/bean/iBean';
import { IBeanInformation } from '../../interfaces/bean/iBeanInformation';
import { positiveDecimal } from '../core/number-text';
import { DeepReadonly } from '../core/read-only';
import { hasFrozenInformation } from './bean-rules';

/** Rules of the bean add and edit forms, as pure functions of the entered data. */

type BeanFields<K extends keyof IBean> = Pick<DeepReadonly<IBean>, K>;

/** A bean is stored only with a name that is more than blanks. */
export function hasBeanName(bean: BeanFields<'name'>): boolean {
  return !!bean.name && bean.name.trim() !== '';
}

/** A bean put into the freezer gets an id of its own once. */
export function needsFrozenId(
  bean: BeanFields<'frozenDate' | 'frozenId'>,
): boolean {
  return !!bean.frozenDate && bean.frozenId === '';
}

/** A new id for a frozen bean: six characters. */
export function newFrozenId(random: () => number = Math.random): string {
  return random().toString(20).substring(2, 8);
}

type FrozenFields = Pick<
  IBean,
  'frozenId' | 'frozenGroupId' | 'frozenStorageType'
>;

/**
 * The freeze fields an edited bean is saved with: none once it has no freeze
 * dates, and an id of its own once it is frozen.
 */
export function frozenFieldsOnEdit(
  bean: BeanFields<'frozenDate' | 'unfrozenDate' | keyof FrozenFields>,
  newId: () => string,
): FrozenFields {
  if (!hasFrozenInformation(bean)) {
    return {
      frozenId: '',
      frozenGroupId: '',
      frozenStorageType: BEAN_FREEZING_STORAGE_ENUM.UNKNOWN,
    };
  }
  return {
    frozenId: needsFrozenId(bean) ? newId() : bean.frozenId,
    frozenGroupId: bean.frozenGroupId,
    frozenStorageType: bean.frozenStorageType,
  };
}

/**
 * The bean that is left alone in the frozen group `groupId` once the bean
 * `uuid` has left it: a group of one is no group any more.
 */
export function aloneInFrozenGroup<
  T extends BeanFields<'frozenGroupId' | 'config'>,
>(beans: readonly T[], groupId: string, uuid: string): T | undefined {
  const remaining = beans.filter(
    (bean) => bean.frozenGroupId === groupId && bean.config.uuid !== uuid,
  );
  return remaining.length === 1 ? remaining[0] : undefined;
}

/**
 * The stored bean that `edited` leaves alone in the frozen group it is
 * stored with, when it is saved without that group.
 */
export function leftAloneInFrozenGroup<
  T extends BeanFields<'frozenGroupId' | 'config'>,
>(
  edited: BeanFields<'frozenGroupId' | 'config'>,
  stored: readonly T[],
): T | undefined {
  const uuid = edited.config.uuid;
  const groupId = stored.find(
    (bean) => bean.config.uuid === uuid,
  )?.frozenGroupId;
  return groupId && !edited.frozenGroupId
    ? aloneInFrozenGroup(stored, groupId, uuid)
    : undefined;
}

const SORT_TEXTS = [
  'country',
  'region',
  'farm',
  'farmer',
  'elevation',
  'harvest_time',
  'variety',
  'processing',
  'certification',
] as const;
const SORT_NUMBERS = ['percentage', 'purchasing_price', 'fob_price'] as const;

/** Whether a sort holds anything the user would miss when the sorts are hidden. */
export function hasSortInformation(
  sort: Readonly<Partial<IBeanInformation>>,
): boolean {
  return (
    SORT_TEXTS.some((field) => !!sort[field]) ||
    SORT_NUMBERS.some((field) => !!sort[field] && sort[field] > 0)
  );
}

/**
 * Whether `beanMix` is a blend. The field holds the key of the mix
 * (`BLEND`); a bean saved with the name of the mix (`Blend`) is a blend too.
 */
export function isBlendMix(beanMix: string | undefined): boolean {
  const blend: readonly string[] = ['BLEND', BEAN_MIX_ENUM.BLEND];
  return blend.includes(beanMix);
}

/**
 * The varieties a bean keeps once its mix is chosen: a blend keeps all of
 * them, any other mix only the first.
 */
export function varietiesForMix<T>(
  beanMix: string | undefined,
  varieties: T[],
): T[] {
  return isBlendMix(beanMix) ? varieties : [varieties[0]];
}

/**
 * A roast time in seconds as that time of the day `now` falls on, which is
 * how the time picker takes and gives it. No time is midnight.
 */
export function roastTimeOfDay(
  seconds: number | null | undefined,
  now: Date,
): string {
  return moment(now)
    .startOf('day')
    .add(seconds || 0, 'seconds')
    .toISOString();
}

/** The seconds since midnight of a time the time picker gave. */
export function roastSeconds(timeOfDay: string): number {
  const time = moment(timeOfDay);
  return moment.duration(time.diff(time.clone().startOf('day'))).asSeconds();
}

/** Where a field holding several values ("Bourbon, Typica; Geisha") is cut. */
const VARIETY_SEPARATOR = /(?:,|; )+/g;

/** The values of a field that holds several, without blanks. */
export function varietyParts(text: string): string[] {
  return text
    .split(VARIETY_SEPARATOR)
    .map((part) => part.trim())
    .filter((part) => part !== '');
}

/** A field holding several values cut before the one being typed, its last. */
export function lastVarietyPart(text: string): { kept: string; last: string } {
  let cut = 0;
  for (const separator of text.matchAll(VARIETY_SEPARATOR)) {
    cut = separator.index + separator[0].length;
  }
  return { kept: text.slice(0, cut), last: text.slice(cut) };
}

interface WithVarieties {
  readonly bean_information?: readonly Readonly<Partial<IBeanInformation>>[];
}

/** The values of a variety field of one bean, each part of a list on its own. */
export function beanVarietyValues(
  bean: WithVarieties,
  field: keyof IBeanInformation,
): string[] {
  return (bean.bean_information ?? []).flatMap((information) => {
    // Old backups can hold a missing variety or a number in a text field.
    const value: unknown = information?.[field];
    return typeof value === 'string' ? varietyParts(value) : [];
  });
}

/**
 * The values of a variety field across `beans`, a list like
 * "Bourbon, Typica; Geisha" split into its parts, for the suggestions.
 */
export function storedVarietyValues(
  beans: readonly WithVarieties[],
  field: keyof IBeanInformation,
): string[] {
  return beans.flatMap((bean) => beanVarietyValues(bean, field));
}

/**
 * The grams of a bag as typed: the input turns a decimal comma into a number
 * only when it loses the focus, and a tap on a button can come first. No
 * weight is 0.
 */
export function parseBagGrams(value: unknown): number {
  return positiveDecimal(value);
}
