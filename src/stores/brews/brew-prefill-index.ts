import { field, isStoredObject, textField } from '../core/stored-entry-fields';
import { brewSeconds } from '../mills/grind-stats';

/**
 * Where a new brew finds its grind settings: the newest ones for every
 * combination the grind chain asks for. Built in one pass over the stored
 * brews, then only looked up.
 */

export type GrindField = 'grind_size' | 'mill_speed' | 'mill_timer';

export interface MillTimer {
  readonly mill_timer: number;
  readonly mill_timer_milliseconds: number;
}

/** A value of a field with the brew it comes from. */
export interface Newest<T> {
  readonly value: T;
  readonly at: number;
  readonly brew: string;
}

export interface GrindValues {
  grind_size?: Newest<string>;
  mill_speed?: Newest<number>;
  mill_timer?: Newest<MillTimer>;
}

/**
 * The group of beans whose brews count as "this bean" for a brew. Until
 * groups of packages exist, a bean is its own group.
 */
export type GroupOf = (brew: Record<string, unknown>) => string;

export const beanAsGroup: GroupOf = (brew) => textOf(field(brew, 'bean', ''));

export interface PrefillIndex {
  /** Newest value of each field per grinder, burrs and preparation. */
  readonly byMillPreparation: ReadonlyMap<string, GrindValues>;
  /** The same per group, grinder, burrs and preparation. */
  readonly byGroupMillPreparation: ReadonlyMap<string, GrindValues>;
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** The key of a group: `rest` is a `millKey`. */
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

function grindOf(brew: Record<string, unknown>): string | undefined {
  const text = textField(brew, 'grind_size');
  const trimmed = text.trim();
  return trimmed === '' || trimmed === '0' ? undefined : text;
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
  at: number,
  brew: string,
): void {
  const kept = values[name];
  // A brew without a value never pushes out an older one with a value; of
  // brews made at the same time, the one stored first stays.
  if (value !== undefined && (!kept || at > kept.at)) {
    (values as Record<GrindField, Newest<unknown>>)[name] = { value, at, brew };
  }
}

function valuesIn(map: Map<string, GrindValues>, at: string): GrindValues {
  let values = map.get(at);
  if (!values) {
    values = {};
    map.set(at, values);
  }
  return values;
}

/**
 * The index of the grind chain, in one pass over the stored brews without
 * sorting. Damaged entries are skipped; brews of archived beans and grinders
 * count, the last package is often the best source. A brew without a bean
 * counts only for its grinder and preparation. Burrs are taken as stored:
 * burrs a grinder does not know only come from a removed entry, which the
 * app never does (see `burr-rules.ts`).
 */
export function prefillIndex(
  storedBrews: readonly unknown[],
  groupOf: GroupOf = beanAsGroup,
): PrefillIndex {
  const byMillPreparation = new Map<string, GrindValues>();
  const byGroupMillPreparation = new Map<string, GrindValues>();
  for (const brew of storedBrews) {
    if (!isStoredObject(brew)) {
      continue;
    }
    const grind = grindOf(brew);
    const speed = positive(brew, 'mill_speed') || undefined;
    const timer = timerOf(brew);
    if (grind === undefined && speed === undefined && timer === undefined) {
      continue;
    }
    const at = brewSeconds(brew);
    const config = field(brew, 'config', null) as { uuid?: unknown } | null;
    const uuid = textOf(config?.uuid);
    const millPreparation = millKey(
      textOf(field(brew, 'mill', '')),
      textOf(field(brew, 'mill_burr', '')),
      textOf(field(brew, 'method_of_preparation', '')),
    );
    const group = groupOf(brew);
    const targets = [valuesIn(byMillPreparation, millPreparation)];
    if (group !== '') {
      targets.push(
        valuesIn(byGroupMillPreparation, groupKey(group, millPreparation)),
      );
    }
    for (const values of targets) {
      keepNewer(values, 'grind_size', grind, at, uuid);
      keepNewer(values, 'mill_speed', speed, at, uuid);
      keepNewer(values, 'mill_timer', timer, at, uuid);
    }
  }
  return { byMillPreparation, byGroupMillPreparation };
}
