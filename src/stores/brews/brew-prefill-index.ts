import { estimateCreatedAt } from '../../classes/changeTracking/changeTracking';
import { storedNumber } from '../../classes/storedFields';
import type { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { field, isStoredObject } from '../core/stored-entry-fields';
import { enteredGrind } from '../mills/last-grind';
import type { StoredBrew } from './brew-overview-rules';
import { hasReminders } from './reminder-rules';

/**
 * Where a new brew finds its values: the newest brew and the newest grind
 * settings for every combination the rules of prefilling ask for. Built in one
 * pass over the stored brews, then only looked up.
 */

export type GrindField =
  'grind_size' | 'mill_speed' | 'mill_feed' | 'mill_timer';

export interface MillTimer {
  readonly mill_timer: number;
  readonly mill_timer_milliseconds: number;
}

/** Which brew something comes from. */
export interface BrewRef {
  /** Uuid of the brew. */
  readonly brew: string;
  /** When it was made, in unix seconds; 0 without a time. */
  readonly at: number;
}

/** A value of a field with the brew it comes from. */
export interface Newest<T> extends BrewRef {
  readonly value: T;
}

export interface GrindValues {
  grind_size?: Newest<string>;
  mill_speed?: Newest<number>;
  mill_feed?: Newest<number>;
  mill_timer?: Newest<MillTimer>;
}

/** The same for one bean, with the brews it was ground for. */
export interface BeanGrindValues extends GrindValues {
  /** Those with a grind size, the newest first; of the same time the one stored first. */
  readonly brews: readonly DatedBrew[];
}

/** The newest brews with something that not every brew has. */
export interface NewestBrews {
  /** By the uuid of the preparation. */
  readonly byPreparation: ReadonlyMap<string, DatedBrew>;
  /** By group and preparation, see `groupKey`. */
  readonly byGroupPreparation: ReadonlyMap<string, DatedBrew>;
}

/** A stored brew with its time in unix seconds; 0 without one. */
export interface DatedBrew {
  readonly brew: StoredBrew;
  readonly at: number;
}

/**
 * The group of beans whose brews count as "this bean" for a brew. Until
 * groups of packages exist, a bean is its own group.
 */
export type GroupOf = (brew: Record<string, unknown>) => string;

export const beanAsGroup: GroupOf = (brew) => textOf(field(brew, 'bean', ''));

export interface PrefillIndex {
  /** The newest brew of all. */
  readonly newest?: DatedBrew;
  /** The newest brew of each preparation, by its uuid. */
  readonly byPreparation: ReadonlyMap<string, DatedBrew>;
  /** The same per group and preparation, see `groupKey`. */
  readonly byGroupPreparation: ReadonlyMap<string, DatedBrew>;
  /** The newest with a target, and with reminders, also where all of these are off. */
  readonly withTarget: NewestBrews;
  readonly withReminders: NewestBrews;
  /** The newest brew made with each kind of machine. */
  readonly byMachine: ReadonlyMap<PreparationDeviceType, DatedBrew>;
  /** Newest value of each field per grinder, burrs and preparation. */
  readonly byMillPreparation: ReadonlyMap<string, GrindValues>;
  /** The same per group, grinder, burrs and preparation. */
  readonly byGroupMillPreparation: ReadonlyMap<string, BeanGrindValues>;
}

interface FillingBrews extends NewestBrews {
  readonly byPreparation: Map<string, DatedBrew>;
  readonly byGroupPreparation: Map<string, DatedBrew>;
}

/** An index while the pass over the brews fills it. */
interface Filling extends PrefillIndex {
  readonly withTarget: FillingBrews;
  readonly withReminders: FillingBrews;
  newest?: DatedBrew;
  readonly byPreparation: Map<string, DatedBrew>;
  readonly byGroupPreparation: Map<string, DatedBrew>;
  readonly byMachine: Map<PreparationDeviceType, DatedBrew>;
  readonly byMillPreparation: Map<string, GrindValues>;
  readonly byGroupMillPreparation: Map<string, BeanGrinds>;
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** The key of what belongs to a group: `rest` is a preparation or a `millKey`. */
export function groupKey(group: string, rest: string): string {
  return `${group}\u0000${rest}`;
}

/** Grinder, burrs and preparation; the base burrs are '', as before burrs. */
export function millKey(
  mill: string,
  burr: string,
  preparation: string,
): string {
  return [mill, burr === mill ? '' : burr, preparation].join('\u0000');
}

function positive(brew: Record<string, unknown>, name: string): number {
  const value = field(brew, name, 0);
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : 0;
}

function timerOf(brew: Record<string, unknown>): MillTimer | undefined {
  const timer = {
    mill_timer: positive(brew, 'mill_timer'),
    mill_timer_milliseconds: positive(brew, 'mill_timer_milliseconds'),
  };
  return timer.mill_timer > 0 || timer.mill_timer_milliseconds > 0
    ? timer
    : undefined;
}

function keepNewer(
  values: GrindValues,
  name: GrindField,
  value: unknown,
  made: BrewRef,
): void {
  const kept = values[name];
  // A brew without a value never pushes out an older one with a value; of
  // brews made at the same time, the one stored first stays.
  if (value !== undefined && (!kept || made.at > kept.at)) {
    // Not spread: with 30,000 brews that makes the pass a fifth slower.
    const { brew, at } = made;
    (values as Record<GrindField, Newest<unknown>>)[name] = { value, brew, at };
  }
}

/**
 * What a bean was ground at. The pass over the brews only notes which they are;
 * they are put in order for the few beans that somebody asks for.
 */
class BeanGrinds implements BeanGrindValues {
  public grind_size?: Newest<string>;
  public mill_speed?: Newest<number>;
  public mill_feed?: Newest<number>;
  public mill_timer?: Newest<MillTimer>;
  private readonly noted: StoredBrew[] = [];
  private newestFirst?: readonly DatedBrew[];

  public note(brew: StoredBrew): void {
    this.noted.push(brew);
  }

  public get brews(): readonly DatedBrew[] {
    return (this.newestFirst ??= this.noted
      .map((brew) => ({ brew, at: brewRef(brew).at }))
      .sort((a, b) => b.at - a.at));
  }
}

/** What `map` has under `key`; an empty one is put there when it has none. */
function entryIn<V>(map: Map<string, V>, key: string, empty: () => V): V {
  let entry = map.get(key);
  if (entry === undefined) {
    entry = empty();
    map.set(key, entry);
  }
  return entry;
}

const noValues = (): GrindValues => ({});
const noBeanGrinds = () => new BeanGrinds();

/**
 * The uuid and the time of a stored brew. Older versions stored the time in
 * milliseconds or as text.
 */
export function brewRef(brew: object): BrewRef {
  const { config } = brew as {
    config?: { uuid?: unknown; unix_timestamp?: unknown };
  };
  return {
    brew: textOf(config?.uuid),
    at: estimateCreatedAt(config?.unix_timestamp) / 1000,
  };
}

/** What the index asks of a stored brew, read once for all of it. */
interface ReadBrew {
  readonly brew: Record<string, unknown>;
  readonly made: BrewRef;
  readonly preparation: string;
  readonly group: string;
  readonly mill: string;
  readonly burr: string;
}

/** A brew without a grind setting has nothing to offer to the grind chain. */
function addGrind(
  index: Filling,
  { brew, made, preparation, group, mill, burr }: ReadBrew,
): void {
  const grind = enteredGrind(brew);
  const speed = positive(brew, 'mill_speed') || undefined;
  const feed = positive(brew, 'mill_feed') || undefined;
  const timer = timerOf(brew);
  if (
    grind === undefined &&
    speed === undefined &&
    feed === undefined &&
    timer === undefined
  ) {
    return;
  }
  const key = millKey(mill, burr, preparation);
  const targets: GrindValues[] = [
    entryIn(index.byMillPreparation, key, noValues),
  ];
  if (group !== '') {
    const ofBean = entryIn(
      index.byGroupMillPreparation,
      groupKey(group, key),
      noBeanGrinds,
    );
    targets.push(ofBean);
    if (grind !== undefined) {
      ofBean.note(brew);
    }
  }
  for (const values of targets) {
    keepNewer(values, 'grind_size', grind, made);
    keepNewer(values, 'mill_speed', speed, made);
    keepNewer(values, 'mill_feed', feed, made);
    keepNewer(values, 'mill_timer', timer, made);
  }
}

function setNewer<K>(map: Map<K, DatedBrew>, key: K, dated: DatedBrew): void {
  const kept = map.get(key);
  if (!kept || dated.at > kept.at) {
    map.set(key, dated);
  }
}

/** `ofGroup` is the key of group and preparation; undefined without a bean. */
function setNewest(
  brews: FillingBrews,
  dated: DatedBrew,
  preparation: string,
  ofGroup: string | undefined,
): void {
  setNewer(brews.byPreparation, preparation, dated);
  if (ofGroup !== undefined) {
    setNewer(brews.byGroupPreparation, ofGroup, dated);
  }
}

const noBrews = (): FillingBrews => ({
  byPreparation: new Map(),
  byGroupPreparation: new Map(),
});

function addBrew(
  index: Filling,
  { brew, made, preparation, group }: ReadBrew,
): void {
  const dated = { brew, at: made.at };
  if (!index.newest || dated.at > index.newest.at) {
    index.newest = dated;
  }
  const ofGroup = group === '' ? undefined : groupKey(group, preparation);
  setNewest(index, dated, preparation, ofGroup);
  // Few brews have one of these.
  if (storedNumber(brew['target_weight']) > 0) {
    setNewest(index.withTarget, dated, preparation, ofGroup);
  }
  if (hasReminders(brew['reminders'])) {
    setNewest(index.withReminders, dated, preparation, ofGroup);
  }
  const machine = (
    field(brew, 'preparationDeviceBrew', null) as {
      type?: PreparationDeviceType;
    } | null
  )?.type;
  const kept = index.byMachine.get(machine);
  // Of brews with a machine made at the same time the one stored last counts,
  // unlike above: it holds the settings the machine was used with last.
  if (machine && (!kept || dated.at >= kept.at)) {
    index.byMachine.set(machine, dated);
  }
}

/**
 * The index of the stored brews, in one pass over them without sorting.
 * Damaged entries are skipped; brews of archived beans and grinders count, the
 * last package is often the best source. A brew without a bean counts only for
 * its grinder and preparation. Burrs are taken as stored: burrs a grinder does
 * not know only come from a removed entry, which the app never does (see
 * `burr-rules.ts`).
 */
export function prefillIndex(
  storedBrews: readonly unknown[],
  groupOf: GroupOf = beanAsGroup,
): PrefillIndex {
  const index: Filling = {
    ...noBrews(),
    withTarget: noBrews(),
    withReminders: noBrews(),
    byMachine: new Map(),
    byMillPreparation: new Map(),
    byGroupMillPreparation: new Map(),
  };
  for (const brew of storedBrews) {
    if (!isStoredObject(brew)) {
      continue;
    }
    const read: ReadBrew = {
      brew,
      made: brewRef(brew),
      preparation: textOf(field(brew, 'method_of_preparation', '')),
      group: groupOf(brew),
      mill: textOf(field(brew, 'mill', '')),
      burr: textOf(field(brew, 'mill_burr', '')),
    };
    addBrew(index, read);
    addGrind(index, read);
  }
  return index;
}
