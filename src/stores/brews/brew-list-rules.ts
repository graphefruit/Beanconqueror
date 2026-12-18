import { BREW_SORT_AFTER } from '../../enums/brews/brewSortAfter';
import { BREW_SORT_ORDER } from '../../enums/brews/brewSortOrder';
import { IBrewPageFilter } from '../../interfaces/brew/iBrewPageFilter';
import { IBrewPageSort } from '../../interfaces/brew/iBrewPageSort';
import { IGrindScale } from '../../interfaces/mill/iMill';
import { LocalDay, localDay, storedSeconds } from '../core/local-day';
import { DeepReadonly } from '../core/read-only';
import { field, textField } from '../core/stored-entry-fields';
import { grindFits } from '../mills/mill-rules';
import {
  beansArchiveMark,
  beanUuidsOfBrew,
  hasBeanParts,
} from './brew-bean-rules';
import { StoredBrew } from './brew-overview-rules';

/** Rules of the brew list, as pure functions of store data. */

export type BrewSegment = 'open' | 'archive';

/**
 * A brew of the list with what filter, sort and search need, without a brew
 * instance. `raw` is the stored entry it was built from.
 */
export interface BrewListRow {
  /** Unique in the list, also for stored brews that share a uuid. */
  readonly key: string;
  readonly uuid: string;
  readonly raw: StoredBrew;
  readonly at: unknown;
  /** When it was made, in seconds; undefined for a stored time that is none. */
  readonly time?: number;
  /** Its day and month on this device, read once with the brew. */
  readonly local?: LocalDay;
  readonly bean: unknown;
  /**
   * The beans of a brew of several, in their order; undefined for a single
   * bean, which `bean` names.
   */
  readonly beans?: readonly string[];
  readonly mill: unknown;
  readonly method_of_preparation: unknown;
  readonly method_of_preparation_tools: readonly unknown[];
  readonly water: unknown;
  readonly vessel: unknown;
  readonly pressure_profile: unknown;
  readonly favourite: unknown;
  readonly best_brew: unknown;
  readonly rating: unknown;
  readonly hasFlow: boolean;
  /** Note and coffee type in lower case, for the search. */
  readonly note: string;
  readonly coffeeType: string;
}

/** What the list needs of a bean, grinder or preparation method. */
export interface BrewReference {
  readonly finished: unknown;
  /** The name in upper case, for the sort. */
  readonly sortName: string;
  /** The texts the search looks in, in lower case. */
  readonly search: readonly string[];
}

export interface BrewReferences {
  readonly beans: ReadonlyMap<string, BrewReference>;
  readonly mills: ReadonlyMap<string, BrewReference>;
  readonly preparations: ReadonlyMap<string, BrewReference>;
}

interface StoredReference {
  readonly config: { readonly uuid: string };
  readonly finished?: unknown;
  readonly name?: unknown;
}

interface StoredBean extends StoredReference {
  readonly roaster?: unknown;
  readonly bean_information?: readonly (Readonly<
    Record<string, unknown>
  > | null)[];
}

const BEAN_INFORMATION_SEARCHED = [
  'variety',
  'country',
  'region',
  'farm',
  'farmer',
  'processing',
] as const;

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function lower(values: readonly unknown[]): string[] {
  return values
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.toLowerCase());
}

/**
 * Of several entries with one uuid the first, as the getters of `Brew` find
 * it.
 */
export function firstByUuid<T extends StoredReference, R>(
  entries: readonly T[],
  describe: (entry: T) => R,
): Map<string, R> {
  const byUuid = new Map<string, R>();
  for (const entry of entries) {
    if (!byUuid.has(entry.config.uuid)) {
      byUuid.set(entry.config.uuid, describe(entry));
    }
  }
  return byUuid;
}

function beanInformation(
  bean: StoredBean,
): NonNullable<StoredBean['bean_information']> {
  const information: unknown = bean.bean_information;
  return Array.isArray(information)
    ? (information as NonNullable<StoredBean['bean_information']>)
    : [];
}

function describeEquipment(entry: StoredReference): BrewReference {
  return {
    finished: entry.finished,
    sortName: text(entry.name).toUpperCase(),
    search: lower([entry.name]),
  };
}

export function brewReferences(
  beans: readonly StoredBean[],
  mills: readonly StoredReference[],
  preparations: readonly StoredReference[],
): BrewReferences {
  return {
    beans: firstByUuid(beans, (bean) => ({
      finished: bean.finished,
      sortName: text(bean.name).toUpperCase(),
      search: lower([
        bean.name,
        bean.roaster,
        ...beanInformation(bean).flatMap((information) =>
          BEAN_INFORMATION_SEARCHED.map((key) => information?.[key]),
        ),
      ]),
    })),
    mills: firstByUuid(mills, describeEquipment),
    preparations: firstByUuid(preparations, describeEquipment),
  };
}

/**
 * The value a row takes for a field the stored brew does not have: the
 * initial value of that field in the brew class.
 */
export const BREW_FIELD_DEFAULTS = Object.freeze({
  config: Object.freeze({ uuid: '', unix_timestamp: 0 }),
  bean: '',
  mill: '',
  method_of_preparation: '',
  method_of_preparation_tools: Object.freeze([]),
  water: '',
  vessel: '',
  pressure_profile: '',
  favourite: false,
  best_brew: false,
  rating: 0,
});

/**
 * One row per stored brew, in their stored order. A field a stored brew does
 * not have counts with its value in `BREW_FIELD_DEFAULTS`. An entry that is
 * no object (damaged import) has no row.
 */
export function toListRows(storedBrews: readonly unknown[]): BrewListRow[] {
  const seen = new Map<string, number>();
  const rows: BrewListRow[] = [];
  for (const entry of storedBrews) {
    if (entry === null || typeof entry !== 'object') {
      continue;
    }
    const brew = entry as Record<string, unknown>;
    const value = (key: keyof typeof BREW_FIELD_DEFAULTS) =>
      field(brew, key, BREW_FIELD_DEFAULTS[key]);
    const config = value('config') as {
      uuid?: unknown;
      unix_timestamp?: unknown;
    } | null;
    const uuid = text(config?.uuid);
    const before = seen.get(uuid) ?? 0;
    seen.set(uuid, before + 1);
    const tools = value('method_of_preparation_tools');
    const time = storedSeconds(config?.unix_timestamp);
    rows.push({
      key: before === 0 ? uuid : `${uuid}#${before}`,
      uuid,
      raw: brew,
      at: config?.unix_timestamp,
      time,
      local: time === undefined ? undefined : localDay(time),
      bean: value('bean'),
      beans: hasBeanParts(brew) ? beanUuidsOfBrew(brew) : undefined,
      mill: value('mill'),
      method_of_preparation: value('method_of_preparation'),
      method_of_preparation_tools: Array.isArray(tools) ? tools : [],
      water: value('water'),
      vessel: value('vessel'),
      pressure_profile: value('pressure_profile'),
      favourite: value('favourite'),
      best_brew: value('best_brew'),
      rating: value('rating'),
      // Older stores hold null or numbers here, read as the brew class does.
      hasFlow: textField(brew, 'flow_profile') !== '',
      note: textField(brew, 'note').toLowerCase(),
      coffeeType: textField(brew, 'coffee_type').toLowerCase(),
    });
  }
  return rows;
}

function finishedOf(
  references: ReadonlyMap<string, BrewReference>,
  uuid: unknown,
): unknown {
  const reference = references.get(uuid as string);
  // A brew whose bean, grinder or method is gone counts as current.
  return reference ? reference.finished : false;
}

/**
 * Current when bean, grinder and preparation method are all not finished,
 * archived when one of them is. A brew of several beans counts as archived
 * by its beans only when all of them are: the rest of an old package is
 * often brewed with a new one. A mark that is neither `true` nor `false`
 * (damaged import) puts the brew in neither segment.
 */
export function segmentOf(
  row: Pick<BrewListRow, 'bean' | 'beans' | 'mill' | 'method_of_preparation'>,
  references: BrewReferences,
): BrewSegment | undefined {
  const marks = [
    row.beans
      ? beansArchiveMark(row.beans, (_uuid) =>
          finishedOf(references.beans, _uuid),
        )
      : finishedOf(references.beans, row.bean),
    finishedOf(references.mills, row.mill),
    finishedOf(references.preparations, row.method_of_preparation),
  ];
  if (marks.every((mark) => mark === false)) {
    return 'open';
  }
  return marks.some((mark) => mark === true) ? 'archive' : undefined;
}

export interface SegmentedRows {
  readonly open: readonly BrewListRow[];
  readonly archive: readonly BrewListRow[];
  /**
   * The archive counts every brew that is not current, also those in
   * neither segment.
   */
  readonly count: Readonly<Record<BrewSegment, number>>;
}

export function bySegment(
  rows: readonly BrewListRow[],
  references: BrewReferences,
): SegmentedRows {
  const open: BrewListRow[] = [];
  const archive: BrewListRow[] = [];
  for (const row of rows) {
    const segment = segmentOf(row, references);
    if (segment === 'open') {
      open.push(row);
    } else if (segment === 'archive') {
      archive.push(row);
    }
  }
  return {
    open,
    archive,
    count: { open: open.length, archive: rows.length - open.length },
  };
}

function includes(values: readonly unknown[] | undefined, value: unknown) {
  return values?.includes(value) ?? false;
}

/**
 * Whether one of the beans of the row is among `beans`. Reads the beans the
 * row was built with, so a filter pass creates nothing per row.
 */
function hasBeanIn(
  row: Pick<BrewListRow, 'bean' | 'beans'>,
  beans: readonly unknown[],
): boolean {
  return row.beans
    ? row.beans.some((_bean) => beans.includes(_bean))
    : beans.includes(row.bean);
}

export function matchesFilter(
  row: BrewListRow,
  filter: DeepReadonly<IBrewPageFilter>,
): boolean {
  if (filter.mill.length > 0 && !includes(filter.mill, row.mill)) {
    return false;
  }
  if (filter.bean.length > 0 && !hasBeanIn(row, filter.bean)) {
    return false;
  }
  if (
    filter.profiles?.length > 0 &&
    !includes(filter.profiles, row.pressure_profile)
  ) {
    return false;
  }
  if (filter.method_of_preparation.length > 0) {
    if (!includes(filter.method_of_preparation, row.method_of_preparation)) {
      return false;
    }
    // Tools can only be chosen with a preparation method.
    if (
      filter.method_of_preparation_tools.length > 0 &&
      !filter.method_of_preparation_tools.some((tool) =>
        row.method_of_preparation_tools.includes(tool),
      )
    ) {
      return false;
    }
  }
  if (filter.favourite && row.favourite !== true) {
    return false;
  }
  if (filter.best_brew && row.best_brew !== true) {
    return false;
  }
  if (filter.chart_data && !row.hasFlow) {
    return false;
  }
  if (
    filter.rating &&
    !(
      (row.rating as number) >= filter.rating.lower &&
      (row.rating as number) <= filter.rating.upper
    )
  ) {
    return false;
  }
  return !(filter.water?.length > 0 && !includes(filter.water, row.water));
}

function compareValues(a: unknown, b: unknown): number {
  if ((a as number) > (b as number)) {
    return 1;
  }
  return (a as number) < (b as number) ? -1 : 0;
}

function sortKey(
  sortAfter: BREW_SORT_AFTER,
  references: BrewReferences,
): ((row: BrewListRow) => unknown) | undefined {
  const nameOf =
    (byUuid: ReadonlyMap<string, BrewReference>, key: keyof BrewListRow) =>
    (row: BrewListRow) =>
      byUuid.get(row[key] as string)?.sortName ?? '';
  switch (sortAfter) {
    case BREW_SORT_AFTER.BREW_DATE:
      return (row) => row.time;
    case BREW_SORT_AFTER.RATING:
      return (row) => row.rating;
    case BREW_SORT_AFTER.GRINDER:
      return nameOf(references.mills, 'mill');
    case BREW_SORT_AFTER.BEAN_NAME:
      return nameOf(references.beans, 'bean');
    case BREW_SORT_AFTER.PREPARATION:
      return nameOf(references.preparations, 'method_of_preparation');
    default:
      return undefined;
  }
}

/**
 * The rows that pass the filter, in the chosen order. The sort is stable;
 * descending reverses the ascending order, so brews of the same value come
 * last stored first. By date, brews without a time come last. Without a
 * known order no brew is listed.
 */
export function filterAndSort(
  rows: readonly BrewListRow[],
  filter: DeepReadonly<IBrewPageFilter>,
  sort: DeepReadonly<IBrewPageSort>,
  references: BrewReferences,
): BrewListRow[] {
  const key = sortKey(sort.sort_after, references);
  if (sort.sort_order === BREW_SORT_ORDER.UNKOWN || key === undefined) {
    return [];
  }
  const shown = rows.filter((row) => matchesFilter(row, filter));
  // A brew without a time has no place among the days: it comes last in
  // either order, as stored.
  const timeless =
    sort.sort_after === BREW_SORT_AFTER.BREW_DATE
      ? shown.filter((row) => row.time === undefined)
      : [];
  const sorted = (
    timeless.length > 0 ? shown.filter((row) => row.time !== undefined) : shown
  ).sort((a, b) => compareValues(key(a), key(b)));
  if (sort.sort_order === BREW_SORT_ORDER.DESCENDING) {
    sorted.reverse();
  }
  return timeless.length > 0 ? [...sorted, ...timeless] : sorted;
}

/**
 * The rows whose note, coffee type, preparation method, bean name, roaster
 * or bean origin contains `searchText`, which is in lower case; of a brew of
 * several beans each bean counts.
 */
export function search(
  rows: readonly BrewListRow[],
  searchText: string,
  references: BrewReferences,
): readonly BrewListRow[] {
  if (!searchText) {
    return rows;
  }
  // Beans and methods are few against the brews: each is looked at once per
  // search, not once per brew.
  const found = (byUuid: ReadonlyMap<string, BrewReference>) => {
    const uuids = new Set<unknown>();
    for (const [uuid, reference] of byUuid) {
      if (reference.search.some((value) => value.includes(searchText))) {
        uuids.add(uuid);
      }
    }
    return uuids;
  };
  const preparations = found(references.preparations);
  const beans = found(references.beans);
  if (preparations.size === 0 && beans.size === 0) {
    return byText(rows, searchText);
  }
  return rows.filter(
    (row) =>
      row.note.includes(searchText) ||
      preparations.has(row.method_of_preparation) ||
      (row.beans
        ? row.beans.some((_bean) => beans.has(_bean))
        : beans.has(row.bean)) ||
      row.coffeeType.includes(searchText),
  );
}

interface RowTexts {
  /** Note and coffee type of each row, one after another. */
  readonly text: string;
  /** Where the texts of each row start; one more for the end. */
  readonly starts: Int32Array;
}

/** Kept per list of rows: they do not change while the brews stay the same. */
const rowTexts = new WeakMap<readonly BrewListRow[], RowTexts>();

/**
 * The rows whose note or coffee type contains `searchText`. One search
 * through the texts of all rows is much faster than one per row, as most
 * rows hold no hit.
 */
function byText(
  rows: readonly BrewListRow[],
  searchText: string,
): BrewListRow[] {
  let texts = rowTexts.get(rows);
  if (!texts) {
    const starts = new Int32Array(rows.length + 1);
    let text = '';
    rows.forEach((row, index) => {
      starts[index] = text.length;
      text += `${row.note}\u0000${row.coffeeType}\u0000`;
    });
    starts[rows.length] = text.length;
    texts = { text, starts };
    rowTexts.set(rows, texts);
  }
  const found: BrewListRow[] = [];
  let index = 0;
  for (
    let at = texts.text.indexOf(searchText);
    at >= 0;
    at = texts.text.indexOf(searchText, texts.starts[index])
  ) {
    while (texts.starts[index + 1] <= at) {
      index++;
    }
    // A hit can reach over the end of the texts of a row: the row decides.
    const row = rows[index];
    if (row.note.includes(searchText) || row.coffeeType.includes(searchText)) {
      found.push(row);
    }
    index++;
  }
  return found;
}

/** Whether filter or search leave out brews. */
export function isFilterActive(
  filter: DeepReadonly<IBrewPageFilter>,
  searchText: string,
  maxRating: number,
): boolean {
  const ratingChanged =
    !!filter.rating &&
    (filter.rating.upper !== maxRating || filter.rating.lower !== -1);
  return (
    filter.bean.length > 0 ||
    filter.water?.length > 0 ||
    filter.method_of_preparation.length > 0 ||
    filter.mill.length > 0 ||
    filter.favourite ||
    filter.chart_data ||
    filter.best_brew ||
    filter.profiles?.length > 0 ||
    ratingChanged ||
    searchText !== ''
  );
}

/** Whether the order is another than the newest first. */
export function isSortActive(sort: DeepReadonly<IBrewPageSort>): boolean {
  return !(
    sort.sort_order === BREW_SORT_ORDER.DESCENDING &&
    sort.sort_after === BREW_SORT_AFTER.BREW_DATE
  );
}

/**
 * The top of the rating range in the filter of `segment`: the highest rating
 * of its brews, at least the top of the rating scale. Any segment but `open`
 * looks at the archived brews.
 */
export function filterRatingMax(
  segments: Pick<SegmentedRows, 'open' | 'archive'>,
  segment: string,
  scaleMax: number,
): number {
  const rows = segment === 'open' ? segments.open : segments.archive;
  return rows.reduce(
    (max, row) =>
      typeof row.rating === 'number' && row.rating > max ? row.rating : max,
    scaleMax,
  );
}

/** The pressure profiles of all brews, each once and sorted, for the filter. */
export function filterPressureProfiles(
  rows: readonly Pick<BrewListRow, 'pressure_profile'>[],
): string[] {
  const profiles = new Set<string>();
  for (const row of rows) {
    if (typeof row.pressure_profile === 'string' && row.pressure_profile) {
      profiles.add(row.pressure_profile);
    }
  }
  return [...profiles].sort();
}

/** Whether one of the chosen preparation methods has tools to filter by. */
export function hasPreparationTools(
  chosen: readonly string[],
  preparations: readonly {
    readonly config: { readonly uuid: string };
    readonly tools?: readonly unknown[];
  }[],
): boolean {
  return preparations.some(
    (preparation) =>
      chosen.includes(preparation.config.uuid) &&
      (preparation.tools?.length ?? 0) > 0,
  );
}

/** The field of a row that names its bean, grinder, method or water. */
export type BrewRowRef =
  'bean' | 'mill' | 'method_of_preparation' | 'water' | 'vessel';

/**
 * The brews of one bean, grinder, preparation method or water, the newest
 * first; brews of the same time keep their stored order. A brew of several
 * beans is one of each of them.
 */
export function rowsOf(
  rows: readonly BrewListRow[],
  ref: BrewRowRef,
  uuid: string,
): BrewListRow[] {
  const beans = [uuid];
  return rows
    .filter((row) =>
      ref === 'bean' ? hasBeanIn(row, beans) : row[ref] === uuid,
    )
    .sort((a, b) => {
      // Compared as the brew instances compared them, whatever was stored.
      const at = (row: BrewListRow) => row.at as number;
      return at(a) < at(b) ? 1 : at(a) > at(b) ? -1 : 0;
    });
}

/**
 * Narrows the brews of a grinder to one bean, preparation and set of burrs
 * (a row of the grind statistics opens them), or to those whose grind size
 * does not fit a scale (`unfitting`, the grinder form shows them). A part
 * left out does not narrow; `burrOf` names the burrs of a row.
 */
export interface BrewNarrowing {
  readonly bean?: string;
  readonly preparation?: string;
  readonly burr?: string;
  readonly unfitting?: IGrindScale;
}

export function narrowRows(
  rows: readonly BrewListRow[],
  narrowing: BrewNarrowing,
  burrOf: (row: BrewListRow) => string,
): BrewListRow[] {
  const { bean, preparation, burr, unfitting } = narrowing;
  return rows.filter(
    (row) =>
      (bean === undefined || row.bean === bean) &&
      (preparation === undefined ||
        row.method_of_preparation === preparation) &&
      (burr === undefined || burrOf(row) === burr) &&
      (unfitting === undefined || grindFits(row.raw, unfitting) === false),
  );
}
