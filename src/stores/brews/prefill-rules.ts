import { estimateCreatedAt } from '../../classes/changeTracking/changeTracking';
import {
  GrindField,
  GrindValues,
  groupKey,
  millKey,
  MillTimer,
  Newest,
  PrefillIndex,
} from './brew-prefill-index';

/**
 * Prefilling a new brew from earlier ones, as pure functions of the index of
 * the stored brews. First part: the grind chain of grind size, speed and timer.
 */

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
        : index.byGroupMillPreparation.get(
            groupKey(choice.group, millPreparation),
          ),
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
