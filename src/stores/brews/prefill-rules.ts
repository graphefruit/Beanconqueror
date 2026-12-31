import { BurrMill, installedBurr, showsBurrChoice } from '../mills/burr-rules';
import {
  BeanGrindValues,
  BrewRef,
  DatedBrew,
  GrindField,
  GrindValues,
  groupKey,
  millKey,
  MillTimer,
  PrefillIndex,
} from './brew-prefill-index';

/**
 * Where a brew finds its values when bean, preparation or grinder change, as
 * pure functions of the index of the stored brews.
 */

export type PrefillRule = 'group-mill-preparation' | 'mill-preparation';

/** A prefilled field: its value, or undefined to leave it empty. */
export interface Prefilled<T> {
  readonly value: T | undefined;
  readonly source: (BrewRef & { rule: PrefillRule }) | undefined;
}

export interface GrindPrefill {
  readonly grind_size: Prefilled<string>;
  readonly mill_speed: Prefilled<number>;
  readonly mill_timer: Prefilled<MillTimer>;
}

export interface GrindChoice {
  /** The group of the chosen bean, '' without a bean. */
  readonly group: string;
  readonly mill: string;
  /** Uuid of the chosen burrs; '' or missing for the base burrs. */
  readonly burr?: string;
  readonly preparation: string;
}

function millKeyOf({ mill, burr, preparation }: GrindChoice): string {
  return millKey(mill, burr ?? '', preparation);
}

/** What the bean of `choice` was ground at with grinder, burrs and preparation. */
export function grindsOfBean(
  index: PrefillIndex,
  choice: GrindChoice,
): BeanGrindValues | undefined {
  return choice.group === ''
    ? undefined
    : index.byGroupMillPreparation.get(
        groupKey(choice.group, millKeyOf(choice)),
      );
}

/**
 * Grind size, speed and timer for a brew with `choice`: the newest value of
 * the same group, grinder, burrs and preparation, else of the same grinder,
 * burrs and preparation, else empty. Never from another preparation (filter
 * and espresso are ground far apart), another grinder or other burrs (the
 * same number grinds differently), never 0.
 */
export function grindChain(
  index: PrefillIndex,
  choice: GrindChoice,
): GrindPrefill {
  const stages: [PrefillRule, GrindValues | undefined][] = [
    ['group-mill-preparation', grindsOfBean(index, choice)],
    ['mill-preparation', index.byMillPreparation.get(millKeyOf(choice))],
  ];
  const pick = <F extends GrindField>(
    name: F,
  ): Prefilled<GrindValues[F]['value']> => {
    for (const [rule, values] of stages) {
      const newest = values?.[name];
      if (newest) {
        const { value, ...source } = newest;
        return { value, source: { ...source, rule } };
      }
    }
    return { value: undefined, source: undefined };
  };
  return {
    grind_size: pick('grind_size'),
    mill_speed: pick('mill_speed'),
    mill_timer: pick('mill_timer'),
  };
}

/**
 * The burrs that are in a grinder; a brew that names none gets them. Only a
 * choice of several depends on the brews, so the index is not asked for else.
 */
export function burrInMill(
  mill: BurrMill,
  index: () => PrefillIndex,
): string | undefined {
  const uses = showsBurrChoice(mill)
    ? index().burrUsesByMill.get(mill.config.uuid)
    : undefined;
  return installedBurr(mill, uses ?? new Map())?.config.uuid;
}

export type BrewRule = 'last-brew' | 'group-preparation' | 'preparation';

/** An earlier brew that a brew is filled from, and the rule that found it. */
export type FoundBrew = DatedBrew & { readonly rule: BrewRule };

/**
 * The brew a brew with another preparation is filled from: the newest one of
 * the same group with it, else the newest one with it.
 */
export function newestWith(
  index: PrefillIndex,
  choice: Pick<GrindChoice, 'group' | 'preparation'>,
): FoundBrew | undefined {
  const { group, preparation } = choice;
  const ofGroup =
    group === ''
      ? undefined
      : index.byGroupPreparation.get(groupKey(group, preparation));
  if (ofGroup) {
    return { ...ofGroup, rule: 'group-preparation' };
  }
  const newest = index.byPreparation.get(preparation);
  return newest && { ...newest, rule: 'preparation' };
}
