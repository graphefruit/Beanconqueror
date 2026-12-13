import { estimateCreatedAt } from '../../classes/changeTracking/changeTracking';
import { field, isStoredObject } from '../core/stored-entry-fields';
import { brewSeconds } from '../mills/grind-stats';

/**
 * Prefilling a new brew from earlier ones, as pure functions of the stored
 * brews. One pass builds an index per data state; each change in the form
 * only reads it. First part: the grind chain of grind size, speed and timer.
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

interface GrindValues {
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

function key(...parts: string[]): string {
  return parts.join('\u0000');
}

/** Grinder, burrs and preparation; the base burrs are '', as before burrs. */
function millKey(mill: string, burr: string, preparation: string): string {
  return key(mill, burr === mill ? '' : burr, preparation);
}

function grindOf(brew: Record<string, unknown>): string | undefined {
  const raw = field(brew, 'grind_size', '');
  const text =
    typeof raw === 'number' && Number.isFinite(raw) ? String(raw) : textOf(raw);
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
        valuesIn(byGroupMillPreparation, key(group, millPreparation)),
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

export type PrefillRule = 'group-mill-preparation' | 'mill-preparation';

/** A prefilled field: its value, or undefined to leave it empty. */
export interface Prefilled<T> {
  readonly value: T | undefined;
  readonly source:
    (Omit<Newest<T>, 'value'> & { rule: PrefillRule }) | undefined;
}

export interface GrindPrefill {
  readonly grind_size?: Prefilled<string>;
  readonly mill_speed?: Prefilled<number>;
  readonly mill_timer?: Prefilled<MillTimer>;
}

export interface GrindChoice {
  /** The group of the chosen bean, '' without a bean. */
  readonly group: string;
  readonly mill: string;
  /** Uuid of the chosen burrs; '' or missing for the base burrs. */
  readonly burr?: string;
  readonly preparation: string;
}

/**
 * Grind size, speed and timer for a brew with `choice`: the newest value of
 * the same group, grinder, burrs and preparation, else of the same grinder,
 * burrs and preparation, else empty. Never from another preparation (filter
 * and espresso are ground far apart), another grinder or other burrs (the
 * same number grinds differently), never 0. Fields in
 * `touched` were set by the user and are left out, so they stay.
 */
export function grindChain(
  index: PrefillIndex,
  choice: GrindChoice,
  options: { readonly touched?: ReadonlySet<GrindField> } = {},
): GrindPrefill {
  const millPreparation = millKey(
    choice.mill,
    choice.burr ?? '',
    choice.preparation,
  );
  const stages: [PrefillRule, GrindValues | undefined][] = [
    [
      'group-mill-preparation',
      choice.group === ''
        ? undefined
        : index.byGroupMillPreparation.get(key(choice.group, millPreparation)),
    ],
    ['mill-preparation', index.byMillPreparation.get(millPreparation)],
  ];
  const pick = <F extends GrindField>(name: F) => {
    for (const [rule, values] of stages) {
      const newest = values?.[name] as Newest<unknown> | undefined;
      if (newest) {
        const { value, ...source } = newest;
        return { value, source: { ...source, rule } };
      }
    }
    return { value: undefined, source: undefined };
  };
  const prefill: Record<string, unknown> = {};
  for (const name of ['grind_size', 'mill_speed', 'mill_timer'] as const) {
    if (!options.touched?.has(name)) {
      prefill[name] = pick(name);
    }
  }
  return prefill;
}

/** What the grind fields of a new brew become when its grinder or burrs change. */
export interface MillChangeFill {
  readonly grind_size?: string;
  readonly mill_speed?: number;
  readonly mill_timer?: MillTimer;
  /** Where the grind size comes from; undefined when it was emptied. */
  readonly grindRule?: PrefillRule;
}

/**
 * The grind fields after a change of grinder or burrs: each field the user
 * has not touched takes the value of the grind chain or is emptied, so no
 * value of the grinder before stays behind. A repeated brew keeps its speed
 * and timer; only the grind size follows.
 */
export function millChangeFill(
  index: PrefillIndex,
  choice: GrindChoice,
  options: {
    readonly touched?: ReadonlySet<GrindField>;
    readonly repeat?: boolean;
  } = {},
): MillChangeFill {
  const touched = new Set<GrindField>(options.touched);
  if (options.repeat) {
    touched.add('mill_speed');
    touched.add('mill_timer');
  }
  const chain = grindChain(index, choice, { touched });
  return {
    ...(chain.grind_size && {
      grind_size: chain.grind_size.value ?? '',
      grindRule: chain.grind_size.source?.rule,
    }),
    ...(chain.mill_speed && { mill_speed: chain.mill_speed.value ?? 0 }),
    ...(chain.mill_timer && {
      mill_timer: chain.mill_timer.value ?? {
        mill_timer: 0,
        mill_timer_milliseconds: 0,
      },
    }),
  };
}

/**
 * The newest brew, of those matching `predicate` when given, without
 * reordering `brews`. Old brews stored in milliseconds compare by the same
 * time as those in seconds; of brews made at the same time, the one stored
 * first wins.
 */
export function newestBrew<
  B extends { readonly config: { readonly unix_timestamp: number } },
>(brews: readonly B[], predicate?: (brew: B) => boolean): B | undefined {
  let newest: B | undefined;
  let newestAt = -1;
  for (const brew of brews) {
    if (predicate && !predicate(brew)) {
      continue;
    }
    const at = estimateCreatedAt(brew.config.unix_timestamp);
    if (at > newestAt) {
      newest = brew;
      newestAt = at;
    }
  }
  return newest;
}
