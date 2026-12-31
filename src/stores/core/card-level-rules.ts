import {
  CARD_GROUPS,
  CARD_LEVELS,
  CardGroup,
  CardLevel,
  cardLevelAllTo,
  CardLevelRow,
  CardLevelSection,
} from '../../interfaces/parameter/iCardLevel';
import { ICardView } from '../../interfaces/parameter/iCardView';
import { TranslatedText } from '../delete-rules';
import { CARD_FIELD_MAX } from './card-field-rules';
import { countKey } from './count-key';
import { DeepReadonly } from './read-only';

/**
 * The views of a list card, shared by the brew and the bean card: compact
 * within standard within detailed. Each value stands in one group, the
 * views or "not on the card". Standard is the stored choice of the card
 * switches; compact, detailed and an own order are optional data beside it.
 * The types live beside the stored data, so building blocks can show them.
 *
 * The limits only stop adding a value to a view. What a user has stored
 * stays as it is, also over a limit and with values out of the form: reading
 * it writes nothing, every value can leave its view, values move within the
 * views they count in, and "Undo" restores a view as it was.
 */
export type { CardGroup, CardLevel, CardLevelRow, CardLevelSection };
export { CARD_LEVELS, cardLevelAllTo };

/** Compact fits one line, also at the narrowest width. */
const COMPACT_MAX = 2;
/** An open card shows at most four more values. */
const CARD_MORE = 4;

/**
 * Each view has its own limit, and a card shows the values of the smaller
 * views besides: standard has room for six of its own beside the two of
 * compact.
 */
const MAX: Readonly<Record<CardGroup, number | undefined>> = {
  compact: COMPACT_MAX,
  standard: CARD_FIELD_MAX,
  detailed: undefined,
  none: undefined,
};

/** How many values a closed card in `level` shows: its limit and those of the smaller views. */
function shortMax(level: CardLevel): number | undefined {
  return level === 'detailed'
    ? undefined
    : CARD_LEVELS.slice(0, CARD_LEVELS.indexOf(level) + 1).reduce(
        (sum, view) => sum + (MAX[view] ?? 0),
        0,
      );
}

/** The view an open card takes its further values from. */
const NEXT: Readonly<Record<CardLevel, CardLevel | undefined>> = {
  compact: 'standard',
  standard: 'detailed',
  detailed: undefined,
};

/** What the views of one card are worked out from. */
export interface CardLevelSource<K extends string> {
  /** All values the card can show, in the order as delivered. */
  readonly keys: readonly K[];
  /** Values with a fixed place on the card: first, never moved. */
  readonly placed: readonly K[];
  /** The stored card switch of a value: on is standard. */
  readonly standard: (key: K) => boolean;
  readonly view: DeepReadonly<ICardView> | undefined;
  /** Compact as delivered: these values, while they are in standard. */
  readonly compactDefault: readonly K[];
  /** Detailed as delivered: whether it shows this value. */
  readonly detailedDefault: (key: K) => boolean;
  /**
   * Whether the form records the value; if not, the card does not show it,
   * but it keeps its place in the views and counts toward their limits, so
   * switched on again it never pushes a view over its limit.
   */
  readonly inForm: (key: K) => boolean;
  /** Whether the editor offers the value at all; if not, it is neither listed, counted nor moved. */
  readonly listed: (key: K) => boolean;
}

/** A change of the views: the card switches and the view data that change. */
export interface CardLevelChange<K extends string> {
  readonly standard: Partial<Record<K, boolean>>;
  readonly view: ICardView<K>;
}

function rank(group: CardGroup): number {
  return CARD_GROUPS.indexOf(group);
}

/** A stored list as safe keys of `keys`; undefined when it is not a list. */
function storedList<K extends string>(
  value: unknown,
  keys: readonly K[],
): K[] | undefined {
  return Array.isArray(value)
    ? keys.filter((key) => value.includes(key))
    : undefined;
}

function groupOf<K extends string>(
  source: CardLevelSource<K>,
  key: K,
  compact: readonly K[] | undefined,
  detailed: readonly K[] | undefined,
): CardGroup {
  if (source.standard(key)) {
    const inCompact = compact
      ? compact.includes(key)
      : source.compactDefault.includes(key);
    return inCompact ? 'compact' : 'standard';
  }
  const inDetailed = detailed
    ? detailed.includes(key)
    : source.detailedDefault(key);
  return inDetailed ? 'detailed' : 'none';
}

/** The group of each value of the card. */
export function cardGroups<K extends string>(
  source: CardLevelSource<K>,
): ReadonlyMap<K, CardGroup> {
  const compact = storedList(source.view?.compact, source.keys);
  const detailed = storedList(source.view?.detailed, source.keys);
  return new Map(
    source.keys.map((key) => [key, groupOf(source, key, compact, detailed)]),
  );
}

/**
 * The values in the order of the card: those with a fixed place first, then
 * the own order, then values it does not name yet, as delivered.
 */
export function cardOrder<K extends string>(source: CardLevelSource<K>): K[] {
  const free = source.keys.filter((key) => !source.placed.includes(key));
  const stored: unknown = source.view?.order;
  const own = Array.isArray(stored)
    ? [...new Set(stored)].filter((key): key is K => free.includes(key as K))
    : [];
  return [
    ...source.keys.filter((key) => source.placed.includes(key)),
    ...own,
    ...free.filter((key) => !own.includes(key)),
  ];
}

/** How a card shows the values of its views beyond what it lets through. */
export interface CardLevelShow<K extends string> {
  /**
   * Keeps its place closed without passing `shown`, so that a card can mark
   * it as missing; open, only values that pass `shown` follow.
   */
  readonly held?: (key: K) => boolean;
  /** Shown elsewhere on an open card (the rating in its head): not counted. */
  readonly free?: (key: K) => boolean;
}

/**
 * The values a card in `level` shows that `shown` lets through (in the form,
 * with a value): closed at most the limit of the view; open first those over
 * the limit, then those of the next view, together at most `CARD_MORE`
 * besides those `free`.
 */
export function cardLevelKeys<K extends string>(
  source: CardLevelSource<K>,
  level: CardLevel,
  shown: (key: K) => boolean,
  { held = () => false, free = () => false }: CardLevelShow<K> = {},
): { short: K[]; more: K[] } {
  const groups = cardGroups(source);
  const order = cardOrder(source);
  const upTo = (view: CardLevel, passes: (key: K) => boolean) =>
    order.filter(
      (key) => passes(key) && rank(groups.get(key) ?? 'none') <= rank(view),
    );
  const own = upTo(level, (key) => shown(key) || held(key));
  const short = own.slice(0, shortMax(level));
  const next = NEXT[level];
  const added = next
    ? upTo(next, shown).filter((key) => !own.includes(key))
    : [];
  let counted = 0;
  const more = [...own.slice(short.length).filter(shown), ...added].filter(
    (key) => free(key) || counted++ < CARD_MORE,
  );
  return { short, more };
}

/**
 * The groups of the editor with their values, counts and limits. A heading
 * counts its own rows, so it never names a value it does not list.
 */
export function cardLevelSections<K extends string>(
  source: CardLevelSource<K>,
): CardLevelSection<K>[] {
  const groups = cardGroups(source);
  const listed = cardOrder(source).filter(source.listed);
  const sections = CARD_GROUPS.map((group): CardLevelSection<K> => {
    const rows = listed
      .filter((key) => groups.get(key) === group)
      .map((key) => ({
        key,
        inForm: source.inForm(key),
        placed: source.placed.includes(key),
      }));
    const max = MAX[group];
    return {
      group,
      rows,
      count: rows.length,
      max,
      full: max !== undefined && rows.length >= max,
    };
  });
  return sections.map((section) => {
    const over = overNote(sections, section);
    return over ? { ...section, over } : section;
  });
}

/**
 * The note under a view over its limit, from before the limit: how many
 * stand in it and how many it has room for, and, where a closed card in this
 * view shows fewer than are in the form, how many it shows; the rest appears
 * open or in the details. Counted are the values of the form, as the card
 * shows them.
 */
function overNote<K extends string>(
  sections: readonly CardLevelSection<K>[],
  section: CardLevelSection<K>,
): CardLevelSection<K>['over'] {
  const level = CARD_LEVELS.find((one) => one === section.group);
  // Only compact and standard have a limit.
  if (!level || section.max === undefined || section.count <= section.max) {
    return undefined;
  }
  const inForm = sections
    .filter((one) => rank(one.group) <= rank(level))
    .reduce((sum, one) => sum + one.rows.filter((row) => row.inForm).length, 0);
  const shown = Math.min(inForm, shortMax(level) ?? inForm);
  const params = {
    count: section.count,
    max: section.max,
    shown,
    hidden: inForm - shown,
  };
  if (params.hidden === 0) {
    return { key: 'CARD_LEVEL_OVER', params };
  }
  return {
    key:
      level === 'compact'
        ? 'CARD_LEVEL_OVER_HIDDEN'
        : 'CARD_LEVEL_OVER_HIDDEN_STANDARD',
    params,
  };
}

/**
 * Whether `key` may go to `to`: into a view only while it has room; a
 * stored choice of more keeps its values.
 */
export function cardLevelAllowed<K extends string>(
  source: CardLevelSource<K>,
  key: K,
  to: CardGroup,
): boolean {
  return (
    cardGroups(source).get(key) === to ||
    !cardLevelSections(source).some(
      (section) => section.group === to && section.full,
    )
  );
}

/**
 * `known` written into the stored list `stored`: values the source does not
 * know (of another kind of method, of a newer version) keep their place, the
 * known ones fill the places of the known ones before, the rest goes last.
 */
function withForeign<K extends string>(
  stored: unknown,
  keys: readonly K[],
  known: readonly K[],
): K[] {
  if (!Array.isArray(stored)) {
    return [...known];
  }
  const rest = [...known];
  const kept = [...new Set(stored)].flatMap((key): K[] => {
    if (typeof key !== 'string') {
      return [];
    }
    if (!keys.includes(key as K)) {
      return [key as K];
    }
    const next = rest.shift();
    return next === undefined ? [] : [next];
  });
  return [...kept, ...rest];
}

function sameMembers<K extends string>(
  keys: readonly K[],
  wanted: (key: K) => boolean,
  now: (key: K) => boolean,
): boolean {
  return keys.every((key) => wanted(key) === now(key));
}

/**
 * The change that puts each value into the group `after` gives it. A part
 * is written only where the stored data would not give that group: what was
 * as delivered stays so as far as it can.
 */
function changeTo<K extends string>(
  source: CardLevelSource<K>,
  after: ReadonlyMap<K, CardGroup>,
): CardLevelChange<K> | undefined {
  const order = cardOrder(source);
  const groupAfter = (key: K) => after.get(key) ?? 'none';
  const standardAfter = (key: K) => rank(groupAfter(key)) <= rank('standard');
  const standard: Partial<Record<K, boolean>> = {};
  for (const key of source.keys) {
    if (standardAfter(key) !== source.standard(key)) {
      standard[key] = standardAfter(key);
    }
  }
  const kept = cardGroups({ ...source, standard: standardAfter });
  const view: ICardView<K> = {};
  for (const group of ['compact', 'detailed'] as const) {
    const wanted = (key: K) => groupAfter(key) === group;
    if (!sameMembers(source.keys, wanted, (key) => kept.get(key) === group)) {
      view[group] = withForeign(
        source.view?.[group],
        source.keys,
        order.filter(wanted),
      );
    }
  }
  return Object.keys(standard).length > 0 || Object.keys(view).length > 0
    ? { standard, view }
    : undefined;
}

/**
 * Puts `key` into the group `to`; undefined when the view is full or
 * nothing changes. The value keeps its place in the order.
 */
export function setCardLevel<K extends string>(
  source: CardLevelSource<K>,
  key: K,
  to: CardGroup,
): CardLevelChange<K> | undefined {
  if (!cardLevelAllowed(source, key, to)) {
    return undefined;
  }
  const after = new Map(cardGroups(source));
  after.set(key, to);
  return changeTo(source, after);
}

/**
 * Moves the values of the group `from` to `cardLevelAllTo`: compact to
 * standard, standard to detailed, detailed off the card, off the card into
 * detailed, those out of the form with them. Undefined when the group has
 * none.
 */
export function cardLevelMoveAll<K extends string>(
  source: CardLevelSource<K>,
  from: CardGroup,
): CardLevelChange<K> | undefined {
  const to = cardLevelAllTo(from);
  const after = new Map(cardGroups(source));
  for (const key of cardLevelMovedAll(source, from)) {
    after.set(key, to);
  }
  return changeTo(source, after);
}

/**
 * Moves `key` `by` places among the values of its group, up (below 0) or
 * down; the other values of the group close up, those of other groups and
 * with a fixed place stay. Undefined when it cannot move.
 */
export function moveCardValue<K extends string>(
  source: CardLevelSource<K>,
  key: K,
  by: number,
): CardLevelChange<K> | undefined {
  const groups = cardGroups(source);
  const order = cardOrder(source).filter((one) => !source.placed.includes(one));
  const same = order.filter((one) => groups.get(one) === groups.get(key));
  const from = same.indexOf(key);
  const to = from + by;
  if (from < 0 || by === 0 || to < 0 || to >= same.length) {
    return undefined;
  }
  const moved = same.filter((one) => one !== key);
  moved.splice(to, 0, key);
  // The group keeps the places it has in the order.
  let next = 0;
  const after = order.map((one) =>
    groups.get(one) === groups.get(key) ? moved[next++] : one,
  );
  return {
    standard: {},
    view: { order: withForeign(source.view?.order, source.keys, after) },
  };
}

/**
 * Whether `key` fits into `group` while the others stand as in `groups`:
 * the view holds fewer than `limit` values. A value the editor does not
 * offer takes no place.
 */
function fits<K extends string>(
  source: CardLevelSource<K>,
  groups: ReadonlyMap<K, CardGroup>,
  key: K,
  group: CardGroup,
  limit: (view: CardLevel) => number,
): boolean {
  if (!source.listed(key)) {
    return true;
  }
  if (group === 'detailed' || group === 'none') {
    return true;
  }
  const taken = source.keys.filter(
    (one) => one !== key && source.listed(one) && groups.get(one) === group,
  ).length;
  return taken < limit(group);
}

/**
 * The change that gives `keys` the group they have in `before` again, e.g.
 * to take back "All one level down"; the other values keep their group, also
 * when they changed since. A view takes as many values as its limit, or as
 * it held in `before` if that was more: taking back restores a view over its
 * limit. A view that has no room now takes a value only as far as the next
 * view with room. Undefined when nothing differs.
 */
export function cardLevelsBack<K extends string>(
  source: CardLevelSource<K>,
  before: CardLevelSource<K>,
  keys: readonly K[],
): CardLevelChange<K> | undefined {
  const was = cardGroups(before);
  // As many as the view held before, if that was more than its limit.
  const limit = (view: CardLevel) =>
    Math.max(
      MAX[view] ?? Infinity,
      before.keys.filter((key) => before.listed(key) && was.get(key) === view)
        .length,
    );
  const after = new Map(cardGroups(source));
  for (const key of keys) {
    const group = was.get(key);
    if (!group) {
      continue;
    }
    const room = CARD_GROUPS.slice(rank(group)).find((one) =>
      fits(source, after, key, one, limit),
    );
    after.set(key, room ?? 'none');
  }
  return changeTo(source, after);
}

/**
 * The values "all" moves out of `from`: those listed, in the order of the
 * card, as far as its target has room; the others stay where they are.
 */
export function cardLevelMovedAll<K extends string>(
  source: CardLevelSource<K>,
  from: CardGroup,
): K[] {
  const groups = cardGroups(source);
  const to = cardLevelAllTo(from);
  const listedIn = (group: CardGroup) =>
    source.keys.filter(
      (key) => source.listed(key) && groups.get(key) === group,
    );
  const room = (MAX[to] ?? Infinity) - listedIn(to).length;
  const leaving = listedIn(from);
  return cardOrder(source)
    .filter((key) => leaving.includes(key))
    .slice(0, Math.max(0, room));
}

/** `{ [name]: value }` for a part of a change with something in it, else nothing. */
export function changedPart<N extends string, T extends object>(
  name: N,
  value: T,
): Partial<Record<N, T>> {
  return Object.keys(value).length > 0
    ? ({ [name]: value } as Record<N, T>)
    : {};
}

/** The view chosen on this device as stored; `first` without one. */
export function cardLevelOf(
  stored: string | null,
  first: CardLevel,
): CardLevel {
  return CARD_LEVELS.find((level) => level === stored) ?? first;
}

/** Standard names this many of its values, then "…". */
const HINT_NAMED = 3;

/**
 * The line under a view in the sheet "View": what a card shows in it, from
 * the `names` of its values in the order of the card.
 */
export function cardLevelHint(
  level: CardLevel,
  names: readonly string[],
  language: string,
): TranslatedText {
  const count = names.length;
  if (level === 'compact') {
    return count > 0
      ? { key: 'CARD_LEVEL_COMPACT_HINT', params: { values: names.join(', ') } }
      : { key: 'CARD_LEVEL_COMPACT_HINT_HEAD', params: {} };
  }
  if (level === 'standard') {
    const named = names.slice(0, HINT_NAMED).join(', ');
    const text = countKey('CARD_LEVEL_STANDARD_HINT', count, language);
    return {
      key: text.key,
      params: {
        ...text.params,
        values: count > HINT_NAMED ? `${named} …` : named,
      },
    };
  }
  return countKey('CARD_LEVEL_DETAILED_HINT', count, language);
}
