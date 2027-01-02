import { IBean } from '../../interfaces/bean/iBean';
import { groupedBy } from '../core/grouped-by';
import { spelledKey } from '../core/name-match';
import { DeepReadonly } from '../core/read-only';
import { storedText } from './bean-page-rules';
import { isSelfRoasted, roastingTypeOf } from './bean-rules';
import { bagKey, packGroupKey } from './pack-group-rules';

/**
 * Which bags the app suggests to join, as they have the same name and roaster, and which it
 * no longer does, as the settings store them. Only the same is suggested, never what is alike.
 */

type StoredBean = DeepReadonly<IBean>;
type BagBean = Pick<StoredBean, 'config' | 'frozenGroupId'>;

const BAG = 'bag:';
const NAME = 'name:';

/** A name as it is compared: dashes, apostrophes and spaces of any number are one space. */
function comparable(text: unknown): string {
  return spelledKey(storedText(text).replace(/[\s\p{Pd}'’‘ʼ`´]+/gu, ' '));
}

/** What two bags of one coffee have in common; '' without a name or a roaster. */
export function coffeeKey(bean: Pick<StoredBean, 'name' | 'roaster'>): string {
  const name = comparable(bean.name);
  const roaster = comparable(bean.roaster);
  return name && roaster ? `${name}|${roaster}` : '';
}

/** Whether two of the texts that say something differ. */
function differ(values: readonly string[]): boolean {
  return new Set(values.filter((value) => value !== '')).size > 1;
}

function countriesOf({ bean_information }: StoredBean): string {
  const countries = (bean_information ?? [])
    .map((origin) => comparable(origin?.country))
    .filter((country) => country !== '');
  return [...new Set(countries)].sort().join('|');
}

function roastTypeOf(bean: StoredBean): string {
  const type = String(roastingTypeOf(bean));
  return type === 'UNKNOWN' ? '' : type;
}

/**
 * The names of the fields that speak against one coffee: decaf or not, another roast type,
 * other countries. A value that is missing contradicts nothing.
 */
export function contradictions(beans: readonly StoredBean[]): string[] {
  return [
    ...(differ(beans.map(({ decaffeinated }) => String(!!decaffeinated)))
      ? ['BEAN_DATA_DECAFFEINATED']
      : []),
    ...(differ(beans.map(roastTypeOf)) ? ['BEAN_DATA_ROASTING_TYPE'] : []),
    ...(differ(beans.map(countriesOf)) ? ['BEAN_DATA_COUNTRY'] : []),
  ];
}

/** Bags that may be one coffee. */
export interface PackSuggestion {
  /** Their `coffeeKey`. */
  readonly key: string;
  readonly beans: readonly StoredBean[];
}

/**
 * At least two bags of the same name and roaster, one of them not archived, that are not on
 * one card yet and do not contradict each other; by name. Never what the user has roasted or
 * `declined`.
 */
export function packSuggestions(
  beans: readonly StoredBean[],
  declined: readonly string[],
): PackSuggestion[] {
  const no = new Set(declined);
  const bags = [...groupedBy(beans, bagKey)]
    .filter(
      ([key, bag]) =>
        !no.has(BAG + key) &&
        !bag.some(
          (bean) => isSelfRoasted(bean) || no.has(BAG + bean.config.uuid),
        ),
    )
    .map(([, bag]) => bag);
  return [...groupedBy(bags, ([first]) => coffeeKey(first))]
    .filter(
      ([key, same]) =>
        !no.has(NAME + key) &&
        new Set(same.map((bag) => packGroupKey(bag[0], bag))).size > 1 &&
        same.flat().some(({ finished }) => !finished) &&
        contradictions(same.flat()).length === 0,
    )
    .map(([key, same]) => ({ key, beans: same.flat() }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

/** The entry that declines suggestions for all bags of this name and roaster. */
export function declinedNameEntry(key: string): string {
  return NAME + key;
}

/** The entry that declines suggestions for the bag of `bean`. */
export function declinedBagEntry(bean: BagBean): string {
  return BAG + bagKey(bean);
}

/**
 * The entries of `declined` that name the bag of one of the `beans`: by its
 * group of portions or by one of its beans, as splitting a bag gives it a new
 * group.
 */
export function declinedOfBags(
  declined: readonly string[],
  beans: readonly BagBean[],
): readonly string[] {
  const names = new Set(
    beans.flatMap((bean) => [declinedBagEntry(bean), BAG + bean.config.uuid]),
  );
  return declined.filter((entry) => names.has(entry));
}

/** Entries to put into the declined suggestions and to take out of them. */
export interface DeclinedChange {
  readonly added: readonly string[];
  readonly removed: readonly string[];
}

/** `declined` after the change; bags of which no bean is stored drop out. */
export function declinedAfter(
  declined: readonly string[],
  { added, removed }: DeclinedChange,
  beans: readonly BagBean[],
): string[] {
  const wanted = [...new Set([...declined, ...added])].filter(
    (entry) => !removed.includes(entry),
  );
  const known = new Set(declinedOfBags(wanted, beans));
  return wanted.filter((entry) => !entry.startsWith(BAG) || known.has(entry));
}
