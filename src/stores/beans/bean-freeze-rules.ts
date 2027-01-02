import { BEAN_FREEZING_STORAGE_ENUM } from '../../enums/beans/beanFreezingStorage';
import { IBean } from '../../interfaces/bean/iBean';
import { DeepReadonly } from '../core/read-only';
import { splitBean } from './bean-split-rules';
import { groupOfBag } from './pack-group-rules';

/**
 * Rules of freezing a bean, whole or in portions, and of taking that back,
 * as pure functions of the stored data.
 */

type StoredBean = DeepReadonly<IBean>;

/** Some portions of one weight. */
export interface FreezeSize {
  readonly count: number;
  readonly grams: number;
  /** What these portions are frozen in; that of `FreezeFields` by default. */
  readonly storage?: BEAN_FREEZING_STORAGE_ENUM;
}

export type FreezeMode = 'portions' | 'whole';

/** Why the bag cannot be frozen in portions: no weight, or brewed empty. */
export type PortionsBlock = 'noWeight' | 'empty';

/** What the sheet asks for besides the portions. */
export interface FreezeFields {
  /** ISO time of freezing. */
  readonly date: string;
  /** What the bag, or a portion of a size without one of its own, is frozen in. */
  readonly storage: BEAN_FREEZING_STORAGE_ENUM;
  readonly note: string;
}

/**
 * What becomes of the bag the portions are taken from: something is left,
 * it is used up and has brews (it goes to the archive), it is used up and
 * kept as an empty bag, or it goes.
 */
export type FreezeEnd = 'rest' | 'archive' | 'emptied' | 'gone';

/** The writes of one freezing, stored with one save. */
export interface FreezePlan {
  /** The portions, in the order of the sizes. */
  readonly add: readonly IBean[];
  /** The bean frozen whole, or the bag the portions are taken from. */
  readonly update?: IBean;
  /** Uuid of the bag that goes. */
  readonly remove?: string;
  readonly end: FreezeEnd | 'whole';
}

/** Old entries may hold text, null or nothing here; that counts as 0. */
export function amount(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function oneDigit(value: number): number {
  return Math.round(value * 10) / 10;
}

/** What is left in the bag to freeze: its weight less what was brewed. */
export function freezeRest(weight: unknown, brewedGrams: number): number {
  return Math.max(0, oneDigit(amount(weight) - amount(brewedGrams)));
}

export function portionsBlocked(
  weight: unknown,
  rest: number,
): PortionsBlock | undefined {
  if (amount(weight) === 0) {
    return 'noWeight';
  }
  return rest > 0 ? undefined : 'empty';
}

export interface FreezeTotals {
  readonly count: number;
  readonly grams: number;
  /** What stays in the bag; below 0 when the portions take more than it has. */
  readonly left: number;
}

export function freezeTotals(
  sizes: readonly FreezeSize[],
  rest: number,
): FreezeTotals {
  const count = sizes.reduce((sum, size) => sum + size.count, 0);
  const grams = oneDigit(
    sizes.reduce((sum, size) => sum + size.count * size.grams, 0),
  );
  return { count, grams, left: oneDigit(rest - grams) };
}

/** Standard portions of 25 g, at most four to start with. */
const START_GRAMS = 25;
const START_COUNT = 4;

/** The size the sheet starts with. */
export function firstSize(rest: number): FreezeSize {
  if (rest < START_GRAMS) {
    return { count: 1, grams: rest > 0 ? rest : 1 };
  }
  return {
    count: Math.min(START_COUNT, Math.floor(rest / START_GRAMS)),
    grams: START_GRAMS,
  };
}

/** "Other size": one portion of the last weight, or of what is left if less. */
export function nextSize(
  sizes: readonly FreezeSize[],
  rest: number,
): FreezeSize {
  const last = sizes.at(-1)?.grams ?? START_GRAMS;
  const { left } = freezeTotals(sizes, rest);
  return { count: 1, grams: left > 0 ? Math.min(last, left) : last };
}

/**
 * Whether an emptied bag keeps something the portions do not take along: a
 * photo, the roaster's QR code or the code of its own QR code or NFC tag.
 */
export function bagHoldsMore(
  bean: Pick<StoredBean, 'attachments' | 'qr_code' | 'internal_share_code'>,
): boolean {
  return (
    (bean.attachments?.length ?? 0) > 0 ||
    !!bean.qr_code ||
    !!bean.internal_share_code
  );
}

export function freezeEnd(
  left: number,
  brews: number,
  holdsMore: boolean,
): FreezeEnd {
  if (left > 0) {
    return 'rest';
  }
  if (brews > 0) {
    return 'archive';
  }
  return holdsMore ? 'emptied' : 'gone';
}

function copyOf(bean: StoredBean): IBean {
  return structuredClone(bean) as IBean;
}

function frozenWith(bean: IBean, fields: FreezeFields): IBean {
  bean.frozenDate = fields.date;
  // A bean thawed before and frozen again is no longer thawed.
  bean.unfrozenDate = '';
  bean.frozenStorageType = fields.storage;
  bean.frozenNote = fields.note;
  return bean;
}

/** The bean itself is frozen; it keeps an id it has. */
export function wholeFreezePlan(
  bean: StoredBean,
  fields: FreezeFields,
  newId: () => string,
): FreezePlan {
  const frozen = frozenWith(copyOf(bean), fields);
  frozen.frozenId = bean.frozenId || newId();
  return { add: [], update: frozen, end: 'whole' };
}

export interface PortionsInput {
  readonly sizes: readonly FreezeSize[];
  readonly fields: FreezeFields;
  /** Grams brewed from the bag and its brews. */
  readonly brewedGrams: number;
  readonly brews: number;
  /** The copied photos of each portion, by its index. */
  readonly photos?: readonly (readonly string[])[];
}

export interface FreezeIds {
  /** A new frozen id. */
  readonly id: () => string;
  /** A new group for a bag frozen in portions the first time. */
  readonly group: () => string;
}

/**
 * The portions as beans of their own and what becomes of the bag. The
 * portions get cost and green bean weight in proportion to their weight; the
 * bag keeps the rest, the brewed part included. Undefined when the portions
 * take more than is left, or there are none.
 */
export function portionsFreezePlan(
  bean: StoredBean,
  input: PortionsInput,
  ids: FreezeIds,
): FreezePlan | undefined {
  const rest = freezeRest(bean.weight, input.brewedGrams);
  const totals = freezeTotals(input.sizes, rest);
  if (portionsBlocked(bean.weight, rest) || !totals.count || totals.left < 0) {
    return undefined;
  }
  const greenWeight = amount(bean.bean_roast_information?.green_bean_weight);
  const split = splitBean(
    { weight: amount(bean.weight), cost: amount(bean.cost), greenWeight },
    input.sizes.flatMap((size) => Array<number>(size.count).fill(size.grams)),
    totals.left === 0
      ? amount(bean.weight) - amount(input.brewedGrams)
      : undefined,
  );
  const group = bean.frozenGroupId || ids.group();
  const storages = input.sizes.flatMap((size) =>
    Array<BEAN_FREEZING_STORAGE_ENUM>(size.count).fill(
      size.storage ?? input.fields.storage,
    ),
  );
  const add = split.bags.map((share, index) => {
    const portion = frozenWith(copyOf(bean), {
      ...input.fields,
      storage: storages[index],
    });
    portion.config = { uuid: '', unix_timestamp: 0 };
    portion.frozenId = ids.id();
    portion.frozenGroupId = group;
    portion.attachments = [...(input.photos?.[index] ?? [])];
    // The codes name the bag, not its portions.
    portion.internal_share_code = '';
    portion.shared = false;
    portion.qr_code = '';
    portion.weight = share.weight;
    portion.cost = share.cost;
    if (greenWeight > 0) {
      portion.bean_roast_information.green_bean_weight = share.greenWeight;
    }
    return portion;
  });
  const end = freezeEnd(totals.left, input.brews, bagHoldsMore(bean));
  if (end === 'gone') {
    return { add, remove: bean.config.uuid, end };
  }
  const bag = copyOf(bean);
  bag.weight = split.rest.weight;
  bag.cost = split.rest.cost;
  if (greenWeight > 0) {
    bag.bean_roast_information.green_bean_weight = split.rest.greenWeight;
  }
  bag.frozenGroupId = group;
  return { add, update: bag, end };
}

/** What a freezing changed, to take it back. */
export interface FreezeDone {
  /** The bean as it was stored before. */
  readonly before: StoredBean;
  /** The bean as stored after, the archiving included; none when it went. */
  readonly after?: StoredBean;
  /** Uuids of the portions. */
  readonly portions: readonly string[];
}

const RESTORED = [
  'weight',
  'cost',
  'frozenGroupId',
  'frozenId',
  'frozenDate',
  'unfrozenDate',
  'frozenStorageType',
  'frozenNote',
  'finished',
] as const;

/** The writes that take a freezing back; see `undoFreezeChanges`. */
export interface FreezeUndo {
  readonly remove: readonly string[];
  readonly update?: IBean;
  /** The bag that went, as it was, with its uuid. */
  readonly restore?: IBean;
}

/**
 * Takes a freezing back: the portions go, and the bean gets back what the
 * freezing changed, only where it still has the value of the freezing, so a
 * change made since stays. A bag that went comes back as it was, with its
 * uuid, but joined with other bags and marked as its portions are by now.
 * Undefined when a portion has been brewed with since: its brews would lose
 * their bean.
 */
export function undoFreezeChanges(
  done: FreezeDone,
  stored: readonly StoredBean[],
  hasBrews: (uuid: string) => boolean,
): FreezeUndo | undefined {
  if (done.portions.some(hasBrews)) {
    return undefined;
  }
  const storedUuids = new Set(stored.map((bean) => bean.config.uuid));
  const remove = done.portions.filter((uuid) => storedUuids.has(uuid));
  const after = done.after;
  if (!after) {
    const restore = copyOf(done.before);
    const portions = stored.filter((bean) => remove.includes(bean.config.uuid));
    if (portions.length) {
      restore.packGroupId = groupOfBag(portions);
      restore.favourite = portions.some((bean) => bean.favourite);
    }
    return { remove, restore };
  }
  const current = stored.find((bean) => bean.config.uuid === after.config.uuid);
  if (!current) {
    return { remove };
  }
  const restored = copyOf(current);
  const target = restored as unknown as Record<string, unknown>;
  for (const key of RESTORED) {
    if (sameValue(current[key], after[key])) {
      target[key] = done.before[key];
    }
  }
  const green = (bean: StoredBean) =>
    bean.bean_roast_information?.green_bean_weight;
  if (
    restored.bean_roast_information &&
    sameValue(green(current), green(after))
  ) {
    restored.bean_roast_information.green_bean_weight = green(done.before);
  }
  return { remove, update: restored };
}

function sameValue(a: unknown, b: unknown): boolean {
  return a === b || (isBlank(a) && isBlank(b));
}

/** A frozen id as a screen reader spells it: "b 8 i 2 d 4". */
export function spelledId(id: string): string {
  return [...id].join(' ');
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined;
}
