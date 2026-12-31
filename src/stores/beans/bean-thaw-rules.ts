import moment from 'moment';

import { IBean } from '../../interfaces/bean/iBean';
import { DeepReadonly } from '../core/read-only';
import { amount, FreezeIds, freezeRest } from './bean-freeze-rules';
import { segmentOf } from './bean-list-rules';
import { isFrozen, shownAgeInDays } from './bean-rules';
import { splitBean } from './bean-split-rules';

/**
 * Rules of thawing a frozen bean, whole or a part of it, as pure functions
 * of the stored data. A thawing is taken back with `undoFreezeChanges`.
 */

type StoredBean = DeepReadonly<IBean>;

export type ThawMode = 'whole' | 'part';

export interface ThawRequest {
  readonly mode: ThawMode;
  /** The grams of a part. */
  readonly grams: number;
  /** ISO time of thawing. */
  readonly date: string;
  /** The copied photos of a part. */
  readonly photos?: readonly string[];
}

/** The writes of one thawing, stored with one save. */
export interface ThawPlan {
  /** The part thawed, a bean of its own. */
  readonly add?: IBean;
  /** The bean thawed whole, or what stays frozen of it. */
  readonly update: IBean;
  readonly mode: ThawMode;
}

function oneDigit(value: number): number {
  return Math.round(value * 10) / 10;
}

/** A part as large as what is left thaws the bean itself, its brews along. */
export function thawsWhole(
  request: Pick<ThawRequest, 'mode' | 'grams'>,
  rest: number,
): boolean {
  return (
    request.mode === 'whole' || (rest > 0 && oneDigit(request.grams) === rest)
  );
}

/** Whether a part of `grams` can be thawed from what is left: some, but no more. */
export function thawPartFits(grams: number, rest: number): boolean {
  return grams > 0 && oneDigit(grams) <= rest;
}

/**
 * What a thawing writes. The whole bean keeps weight, cost and brews and
 * only gets the day it was thawed. A part becomes a bean of its own with a
 * frozen id of its own in the same bag, with cost and green bean weight in
 * proportion to its weight; the frozen bean keeps the rest. Undefined for a
 * bean that is not frozen, or a part that does not fit.
 */
export function thawPlan(
  bean: StoredBean,
  request: ThawRequest,
  brewedGrams: number,
  ids: FreezeIds,
): ThawPlan | undefined {
  if (!isFrozen(bean)) {
    return undefined;
  }
  const rest = freezeRest(bean.weight, brewedGrams);
  if (thawsWhole(request, rest)) {
    const thawed = structuredClone(bean) as IBean;
    thawed.unfrozenDate = request.date;
    return { update: thawed, mode: 'whole' };
  }
  if (!thawPartFits(request.grams, rest)) {
    return undefined;
  }
  const greenWeight = amount(bean.bean_roast_information?.green_bean_weight);
  const split = splitBean(
    { weight: amount(bean.weight), cost: amount(bean.cost), greenWeight },
    [oneDigit(request.grams)],
  );
  const group = bean.frozenGroupId || ids.group();
  const part = structuredClone(bean) as IBean;
  part.config = { uuid: '', unix_timestamp: 0 };
  part.frozenId = ids.id();
  part.frozenGroupId = group;
  part.unfrozenDate = request.date;
  part.attachments = [...(request.photos ?? [])];
  // The codes name the bag, not a part of it.
  part.internal_share_code = '';
  part.shared = false;
  part.qr_code = '';
  part.weight = split.bags[0].weight;
  part.cost = split.bags[0].cost;
  const frozen = structuredClone(bean) as IBean;
  frozen.weight = split.rest.weight;
  frozen.cost = split.rest.cost;
  frozen.frozenGroupId = group;
  if (greenWeight > 0) {
    part.bean_roast_information.green_bean_weight = split.bags[0].greenWeight;
    frozen.bean_roast_information.green_bean_weight = split.rest.greenWeight;
  }
  return { add: part, update: frozen, mode: 'part' };
}

export interface ThawFigures {
  /** The grams that stay frozen of the bean. */
  readonly staysFrozen: number;
  /** The cost the thawed beans take along. */
  readonly cost: number;
}

/** What the sheet shows of a thawing of `grams` from what is left, `rest`. */
export function thawFigures(
  bean: Pick<StoredBean, 'weight' | 'cost'>,
  request: Pick<ThawRequest, 'mode' | 'grams'>,
  rest: number,
): ThawFigures {
  const cost = amount(bean.cost);
  if (thawsWhole(request, rest)) {
    return { staysFrozen: 0, cost };
  }
  const grams = Math.max(0, oneDigit(request.grams));
  const [part] = splitBean(
    { weight: amount(bean.weight), cost, greenWeight: 0 },
    [grams],
  ).bags;
  return {
    staysFrozen: Math.max(0, oneDigit(rest - grams)),
    cost: amount(part.cost),
  };
}

export interface ThawAge {
  /** The age of the bean once thawed at the time given. */
  readonly days: number;
  /** The days it was frozen, and as how many of its age they count. */
  readonly frozenDays: number;
  readonly counted: number;
}

/** The age a bean has once thawed `now`; undefined where it has none to show. */
export function thawAge(
  bean: Pick<
    StoredBean,
    'roastingDate' | 'finished' | 'frozenDate' | 'unfrozenDate'
  >,
  now: number,
): ThawAge | undefined {
  const date = new Date(now).toISOString();
  const days = shownAgeInDays(
    { ...bean, finished: false, unfrozenDate: date },
    now,
    undefined,
  );
  if (days === undefined || !bean.frozenDate) {
    return undefined;
  }
  const frozenDays = Math.max(
    0,
    moment(now)
      .startOf('day')
      .diff(moment(bean.frozenDate).startOf('day'), 'days'),
  );
  return {
    days,
    frozenDays,
    counted: Math.floor(frozenDays / 90),
  };
}

type BagBean = Pick<
  StoredBean,
  'frozenGroupId' | 'frozenDate' | 'unfrozenDate' | 'finished'
> & { readonly config: { readonly uuid: string } };

/**
 * The other portions on the card of the bag `bean` lies in: frozen from the
 * same bag and in the same state of the list.
 */
export function frozenBagmates<T extends BagBean>(
  bean: BagBean,
  entries: readonly T[],
): T[] {
  if (!bean.frozenGroupId || !isFrozen(bean)) {
    return [];
  }
  const state = segmentOf(bean);
  return entries.filter(
    (other) =>
      other.config.uuid !== bean.config.uuid &&
      other.frozenGroupId === bean.frozenGroupId &&
      isFrozen(other) &&
      segmentOf(other) === state,
  );
}
