import { IBean } from '../../interfaces/bean/iBean';
import { IBeanPageFilter } from '../../interfaces/bean/iBeanPageFilter';
import { FilterValue, filterValue } from '../core/filter-value';
import { groupedBy } from '../core/grouped-by';
import {
  isStartStates,
  shownStates,
  StateHead,
  underStateHeads,
  withoutState,
} from '../core/list-states';
import { nameMatches } from '../core/name-match';
import { DeepReadonly } from '../core/read-only';
import { isFrozen, isSelfRoasted } from './bean-rules';
import { isSameRange } from './bean-sheet-rules';
import type { BeanUsage } from './bean-usage.store';
import { orderedPacks, PackCount, packCount } from './pack-card-rules';
import type { PackGroups } from './pack-group-rules';

/** The tabs of the bean list and of the bean chooser. */
export type BeanSegment = 'open' | 'archive' | 'frozen';

export function perSegment<T>(create: () => T): Record<BeanSegment, T> {
  return { open: create(), archive: create(), frozen: create() };
}

export function segmentOf(
  bean: Pick<DeepReadonly<IBean>, 'finished' | 'frozenDate' | 'unfrozenDate'>,
): BeanSegment {
  if (bean.finished) {
    return 'archive';
  }
  return isFrozen(bean) ? 'frozen' : 'open';
}

/**
 * An available bean: neither archived nor frozen. The bean list, the widget
 * and the statistics count by this one rule.
 */
export function isActiveBean(
  bean: Pick<DeepReadonly<IBean>, 'finished' | 'frozenDate' | 'unfrozenDate'>,
): boolean {
  return segmentOf(bean) === 'open';
}

/** The stored beans sorted by name, as a new list. */
export function beansByName<T extends { readonly name: string }>(
  entries: readonly T[],
): T[] {
  return [...entries].sort((a, b) => a.name.localeCompare(b.name));
}

export function countBySegment(
  beans: readonly Pick<
    DeepReadonly<IBean>,
    'finished' | 'frozenDate' | 'unfrozenDate'
  >[],
): Record<BeanSegment, number> {
  const count = perSegment(() => 0);
  for (const bean of beans) {
    count[segmentOf(bean)]++;
  }
  return count;
}

/** The states of a bean in the order of their groups in the list. */
export const BEAN_STATES: readonly BeanSegment[] = [
  'open',
  'frozen',
  'archive',
];

/** The name of each state, in the sheet, on its chip and over its cards. */
export const BEAN_STATE_NAMES: Readonly<Record<BeanSegment, string>> = {
  open: 'PAGE_BEANS_LIST_OBTAINABLE',
  frozen: 'FROZEN_BEANS',
  archive: 'ARCHIVED',
};

/** What the list shows while nothing else is chosen: the beans in stock. */
export const START_STATES: readonly BeanSegment[] = ['open'];

/** What the list shows of the beans that pass the filters. */
export interface BeanListView {
  readonly query: string;
  /** The states ticked under "Show"; none, as before there was a choice, is the stock. */
  readonly states: readonly BeanSegment[];
  /** The bags of one coffee that share a card; without them each has its own. */
  readonly packs?: PackView;
}

export interface PackView {
  /** Over all stored beans, so a filter leaves a group what it is. */
  readonly groups: PackGroups;
  /** The group of a bean by its uuid. */
  readonly groupOf: ReadonlyMap<string, string>;
  readonly usageOf: (uuid: string) => BeanUsage;
}

/**
 * The states of `chosen` that the list offers, in the order of the groups;
 * the beans in stock when none is left, as the list never shows nothing.
 */
export function offeredStates(
  chosen: readonly BeanSegment[],
  offered: readonly BeanSegment[],
): BeanSegment[] {
  return shownStates(chosen, offered, BEAN_STATES, START_STATES);
}

function isStart(states: readonly BeanSegment[]): boolean {
  return isStartStates(states, START_STATES);
}

type ListBean = Pick<
  DeepReadonly<IBean>,
  'finished' | 'frozenDate' | 'unfrozenDate' | 'frozenGroupId'
> &
  Partial<Pick<DeepReadonly<IBean>, 'weight' | 'roastingDate'>> & {
    readonly config: { readonly uuid: string };
  };

/** The bags of one coffee in one state on one card, the one to brew with first. */
export interface PackCards<T> {
  readonly group: string;
  readonly beans: readonly T[];
  /** All of the group in this state, also those search and filters leave out. */
  readonly total: PackCount;
  readonly others?: PackOthers;
}

/** The bags of a group over all states, as the quiet rows of its card count them. */
export interface PackOthers {
  readonly bags: number;
  /** Its bags with something archived, and those archived whole. */
  readonly archived: number;
  readonly past: number;
  /** Its beans in the freezer. */
  readonly frozen: readonly DeepReadonly<IBean>[];
}

/**
 * A card of the list: one bean, the portions of one bag in one state, or
 * several bags of one coffee in one state.
 */
export interface BeanRow<T> {
  readonly key: string;
  /** The bean of the card; of a bag its first portion, of several bags the first. */
  readonly bean: T;
  /** The portions of a bag, the bean among them; empty for one bean. */
  readonly portions: readonly T[];
  readonly packs?: PackCards<T>;
  /** The first card of a state, while the list shows several: its head. */
  readonly head?: StateHead<BeanSegment>;
}

export interface BeanListResult<T> {
  readonly rows: BeanRow<T>[];
  /** The beans on the cards. */
  readonly shown: number;
  /** The cards of the beans passing the filters, per state, a bag of portions as one. */
  readonly counts: Record<BeanSegment, number>;
  /** Archived beans passing the filters that the list does not show. */
  readonly archived: number;
}

/**
 * The cards of the bean list from `beans`, which passed search and
 * filters in their order: a search finds over all states, otherwise the
 * states ticked show. With beans of several states the cards go by state,
 * each state headed by its count. The portions of a bag in one state share
 * the card of the first of them, as do the bags of one coffee.
 */
export function beanListRows<T extends ListBean>(
  beans: readonly T[],
  view: BeanListView,
): BeanListResult<T> {
  const showing = shownSegments(view);
  // Counted as the heads count, so the sheet and the list say one number.
  const cards = sharedCards(beans, view.packs);
  const counts = countBySegment(cards.map((row) => row.bean));
  const shown = beans.filter((bean) => showing.has(segmentOf(bean)));
  return {
    rows: byState(cards.filter((row) => showing.has(segmentOf(row.bean)))),
    shown: shown.length,
    counts,
    // The note under an empty list says beans, so a bag counts each portion.
    archived: showing.has('archive') ? 0 : countBySegment(beans).archive,
  };
}

function shownSegments(view: BeanListView): ReadonlySet<BeanSegment> {
  if (view.query.trim() !== '') {
    return new Set(['open', 'frozen', 'archive']);
  }
  return new Set(isStart(view.states) ? START_STATES : view.states);
}

/**
 * The rows in the order of the states, a head on the first of each, if
 * several; a head counts the cards below it, a bag of portions as one.
 */
function byState<T extends ListBean>(rows: BeanRow<T>[]): BeanRow<T>[] {
  const groups = perSegment((): BeanRow<T>[] => []);
  for (const row of rows) {
    groups[segmentOf(row.bean)].push(row);
  }
  return underStateHeads(groups, BEAN_STATES);
}

type SearchedBean = Pick<
  DeepReadonly<IBean>,
  | 'name'
  | 'roaster'
  | 'note'
  | 'aromatics'
  | 'frozenId'
  | 'ean_article_number'
  | 'bean_information'
>;

/**
 * The texts a search finds a bean by: name, roaster, notes, aromatics, each
 * origin's country, region, farm, farmer, harvest, elevation, processing
 * and variety, the frozen id and the EAN.
 */
export function beanSearchTexts(bean: SearchedBean): string[] {
  const origins = (bean.bean_information ?? []).flatMap((origin) => [
    origin?.variety,
    origin?.country,
    origin?.region,
    origin?.farm,
    origin?.farmer,
    origin?.harvest_time,
    origin?.elevation,
    origin?.processing,
  ]);
  return [
    bean.note,
    bean.name,
    bean.roaster,
    bean.aromatics,
    ...origins,
    bean.frozenId,
    bean.ean_article_number,
  ]
    .filter(
      (value: unknown): value is string | number =>
        // Older versions stored names as numbers.
        typeof value === 'string' || typeof value === 'number',
    )
    .map(String);
}

/** A card of the bean chooser of a filter. */
export interface BeanPickItem<T> extends BeanRow<T> {
  /** One of several bags of a coffee. */
  readonly packed?: boolean;
  /** Above the first of them: one box for all their beans. */
  readonly all?: { readonly bags: number; readonly uuids: readonly string[] };
  /** Archived, under the head of another state beside the bags it belongs to. */
  readonly archived?: boolean;
}

/** The found beans of one coffee under the head of the first of them, those in stock first. */
function addTogether<T extends ListBean>(
  states: Record<BeanSegment, BeanPickItem<T>[]>,
  found: readonly T[],
  bags: readonly (readonly unknown[])[],
): void {
  const sorted = BEAN_STATES.flatMap((state) =>
    found.filter((bean) => segmentOf(bean) === state),
  );
  const state = segmentOf(sorted[0]);
  const all =
    bags.flat().length === sorted.length
      ? { bags: bags.length, uuids: sorted.map(({ config }) => config.uuid) }
      : undefined;
  sorted.forEach((bean, at) =>
    states[state].push({
      key: bean.config.uuid,
      bean,
      portions: [],
      packed: true,
      ...(all && at === 0 ? { all } : {}),
      ...(bean.finished && state !== 'archive' ? { archived: true } : {}),
    }),
  );
}

/**
 * The cards of the bean chooser of a filter: every bean, also each frozen
 * portion on its own, as each is a bean of its brews; found by a word of
 * the texts the bean list searches, by name under the head of its state,
 * counted by the hits. The `pinned` lead their state, so a tick does not
 * move a card while the chooser is open. The bags of one coffee (`packs`)
 * stand together in the state of the first of them; where the search leaves
 * none of them out, the first carries a box for all.
 */
export function beanPickRows<T extends ListBean & SearchedBean>(
  beans: readonly T[],
  query: string,
  pinned: readonly string[] = [],
  packs: PackGroups = new Map(),
): BeanPickItem<T>[] {
  const states = perSegment((): BeanPickItem<T>[] => []);
  const groupOf = new Map(
    [...packs].flatMap(([group, bags]) =>
      bags.flat().map(({ config }) => [config.uuid, group] as const),
    ),
  );
  const all = query.trim() === '';
  const first = new Set(pinned);
  const named = beansByName(beans);
  const ordered = [
    ...named.filter((bean) => first.has(bean.config.uuid)),
    ...named.filter((bean) => !first.has(bean.config.uuid)),
  ];
  const found = ordered.filter(
    (bean) =>
      all || beanSearchTexts(bean).some((text) => nameMatches(text, query)),
  );
  const members = groupedBy(
    found,
    ({ config }) => groupOf.get(config.uuid) ?? '',
  );
  for (const bean of found) {
    const group = groupOf.get(bean.config.uuid);
    const coffee = members.get(group);
    if (!coffee) {
      states[segmentOf(bean)].push({
        key: bean.config.uuid,
        bean,
        portions: [],
      });
    } else if (coffee[0] === bean) {
      addTogether(states, coffee, packs.get(group));
    }
  }
  // A head counts the beans in its state, wherever their bags stand.
  const counts = countBySegment(found);
  return underStateHeads(states, BEAN_STATES).map((row) =>
    row.head
      ? { ...row, head: { ...row.head, count: counts[row.head.state] } }
      : row,
  );
}

/** What the boxes and chips of the sheet count among the beans shown. */
export interface BeanSheetCounts {
  readonly favourite: number;
  readonly selfRoasted: number;
  readonly roasters: ReadonlyMap<string, number>;
}

/**
 * The favourites, the self-roasted and the beans of each roaster in the
 * states the list shows with `view`, so each counts what the result of the
 * filter counts. One pass over the beans, as the sheet counts again on
 * every tick.
 */
export function beanSheetCounts(
  beans: readonly Pick<
    DeepReadonly<IBean>,
    | 'roaster'
    | 'favourite'
    | 'bean_roast_information'
    | 'finished'
    | 'frozenDate'
    | 'unfrozenDate'
  >[],
  view: BeanListView,
): BeanSheetCounts {
  const showing = shownSegments(view);
  const roasters = new Map<string, number>();
  let favourite = 0;
  let selfRoasted = 0;
  for (const bean of beans) {
    if (showing.has(segmentOf(bean))) {
      roasters.set(bean.roaster, (roasters.get(bean.roaster) ?? 0) + 1);
      favourite += bean.favourite ? 1 : 0;
      selfRoasted += isSelfRoasted(bean) ? 1 : 0;
    }
  }
  return { favourite, selfRoasted, roasters };
}

/**
 * One row per bean; the bags of one coffee in stock or in the archive, and
 * the portions of a bag in one state, in the row of the first of them. Frozen
 * beans share a row by their bag alone.
 */
function sharedCards<T extends ListBean>(
  beans: readonly T[],
  packs: PackView | undefined,
): BeanRow<T>[] {
  const packed = groupedBy(beans, (bean) => packsKey(bean, packs));
  const keyOf = (bean: T) => {
    const key = packsKey(bean, packs);
    return packed.get(key)?.length > 1 ? key : portionsKey(bean);
  };
  const cards = groupedBy(beans, keyOf);
  const rows: BeanRow<T>[] = [];
  const done = new Set<string>();
  for (const bean of beans) {
    const key = keyOf(bean);
    const shared = cards.get(key);
    if (!shared || shared.length < 2) {
      rows.push({ key: bean.config.uuid, bean, portions: [] });
    } else if (!done.has(key)) {
      done.add(key);
      rows.push(
        packed.has(key)
          ? packsRow(key, shared, packs)
          : { key, bean, portions: shared },
      );
    }
  }
  return rows;
}

/** The bag of a portion in its state; '' for a bean with a card of its own. */
function portionsKey(bean: ListBean): string {
  // The bag the portions came from keeps their group id but was never
  // frozen itself: a card of its own, so a search does not show it as theirs.
  return bean.frozenGroupId && bean.frozenDate
    ? `group-${bean.frozenGroupId}-${segmentOf(bean)}`
    : '';
}

/** The group of a bag in its state; '' for one alone or a frozen one. */
function packsKey(bean: ListBean, packs: PackView): string {
  const group = packs?.groupOf.get(bean.config.uuid);
  const state = segmentOf(bean);
  return group && state !== 'frozen' ? `packs-${group}-${state}` : '';
}

function packsRow<T extends ListBean>(
  key: string,
  packed: readonly T[],
  { groups, groupOf, usageOf }: PackView,
): BeanRow<T> {
  const ordered = orderedPacks(packed, usageOf);
  const [bean] = ordered;
  const group = groupOf.get(bean.config.uuid);
  const state = segmentOf(bean);
  const bags = groups.get(group);
  const all = bags.flat().filter((one) => segmentOf(one) === state);
  return {
    key,
    bean,
    portions: [],
    packs: {
      group,
      beans: ordered,
      total: packCount(all),
      others: {
        bags: bags.length,
        archived: bags.filter((bag) => bag.some((one) => one.finished)).length,
        past: bags.filter((bag) => bag.every((one) => one.finished)).length,
        frozen: bags.flat().filter((one) => segmentOf(one) === 'frozen'),
      },
    },
  };
}

export type BeanFilterKind =
  | 'favourite'
  | 'self_roasted'
  | 'state'
  | 'type'
  | 'roaster'
  | 'rating'
  | 'roast'
  | 'from'
  | 'to';

/**
 * The values that narrow the list, one chip each: favourites, self-roasted, each state
 * ticked unless only the beans in stock show, each roasting type and
 * roaster, then each range and date that differs from the start `none`.
 * The sort is no filter.
 */
export function beanFilterValues(
  filter: IBeanPageFilter,
  none: IBeanPageFilter,
  states: readonly BeanSegment[],
): FilterValue<BeanFilterKind>[] {
  const each = (kind: BeanFilterKind, values: readonly string[] = []) =>
    [...new Set(values)].map((value) => filterValue(kind, value));
  const when = (set: unknown, kind: BeanFilterKind, value = '') =>
    set ? [filterValue(kind, value)] : [];
  return [
    ...when(filter.favourite, 'favourite'),
    ...when(filter.self_roasted, 'self_roasted'),
    ...each('state', isStart(states) ? [] : states),
    ...each('type', filter.bean_roasting_type),
    ...each('roaster', filter.bean_roaster),
    ...when(!isSameRange(filter.rating, none.rating), 'rating'),
    ...when(!isSameRange(filter.roast_range, none.roast_range), 'roast'),
    ...when(filter.roastingDateStart, 'from', filter.roastingDateStart),
    ...when(filter.roastingDateEnd, 'to', filter.roastingDateEnd),
  ];
}

/** The filters set, as many as there are chips. */
export function beanFilterCount(
  filter: IBeanPageFilter,
  none: IBeanPageFilter,
  states: readonly BeanSegment[],
): number {
  return beanFilterValues(filter, none, states).length;
}

/**
 * Filter and states without the value of the chip `key`; a range or date
 * goes back to the start `none`, the last state to the beans in stock.
 * Without a roaster left the field goes, as an empty list would let no
 * bean pass.
 */
export function withoutBeanFilterValue(
  filter: IBeanPageFilter,
  none: IBeanPageFilter,
  states: readonly BeanSegment[],
  key: string,
): { filter: IBeanPageFilter; states: BeanSegment[] } {
  const chip = beanFilterValues(filter, none, states).find(
    (one) => one.key === key,
  );
  const next = { ...filter };
  const rest =
    chip?.kind === 'state'
      ? withoutState(states, chip.value, START_STATES)
      : [...states];
  switch (chip?.kind) {
    case 'favourite':
      next.favourite = false;
      break;
    case 'self_roasted':
      next.self_roasted = false;
      break;
    case 'type':
      next.bean_roasting_type = filter.bean_roasting_type.filter(
        (type) => String(type) !== chip.value,
      );
      break;
    case 'roaster': {
      const roasters = filter.bean_roaster.filter(
        (roaster) => roaster !== chip.value,
      );
      if (roasters.length > 0) {
        next.bean_roaster = roasters;
      } else {
        delete next.bean_roaster;
      }
      break;
    }
    case 'rating':
      next.rating = none.rating;
      break;
    case 'roast':
      next.roast_range = none.roast_range;
      break;
    case 'from':
      next.roastingDateStart = '';
      break;
    case 'to':
      next.roastingDateEnd = '';
      break;
  }
  return { filter: next, states: rest };
}
