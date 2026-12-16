import { ISettings } from '../../interfaces/settings/iSettings';
import { IVessel } from '../../interfaces/vessel/iVessel';
import type { EquipmentUsage } from '../brews/brew-usage-rules';
import { sortedByUse } from '../brews/usage-sort';
import { isArchived } from '../core/archive-rules';
import { nameMatches } from '../core/name-match';
import { DeepReadonly } from '../core/read-only';
import { field, isStoredObject } from '../core/stored-entry-fields';
import { inOwnOrder, vesselLists } from './vessel-rules';

/** Rules of the vessel in the brew form (V5 T13), as pure functions. */

type ChoosableVessel = Pick<
  DeepReadonly<IVessel>,
  'name' | 'finished' | 'sort_index'
> & { readonly config: { readonly uuid: string } };

/** What decides the prefill of a brew: the own fields of a method, else the general ones. */
interface PrefillFields {
  readonly manage_parameters: {
    readonly set_last_coffee_brew: boolean;
    readonly vessel: boolean;
  };
  readonly default_last_coffee_parameters: { readonly vessel: boolean };
}

/**
 * Whether a new brew takes its vessel from the last brews: the method's own
 * prefill when it uses its own fields and prefills, else the general one.
 * Never while the vessel is out of the form.
 */
export function prefillsVessel(
  preparation:
    (PrefillFields & { readonly use_custom_parameters: boolean }) | undefined,
  settings: PrefillFields,
): boolean {
  const ownFields = preparation?.use_custom_parameters === true;
  if (!(ownFields ? preparation : settings).manage_parameters.vessel) {
    return false;
  }
  const own =
    ownFields && preparation.manage_parameters.set_last_coffee_brew === true;
  if (!own && !settings.manage_parameters.set_last_coffee_brew) {
    return false;
  }
  return (
    (own ? preparation : settings).default_last_coffee_parameters.vessel ===
    true
  );
}

/** How many vessels "Last used with this method" offers. */
export const RECENT_VESSELS = 3;

/**
 * The vessels of the stored brews of one method, the one used last first,
 * each once. A brew without a vessel or without a time counts as oldest.
 */
export function recentVesselUuids(storedBrews: readonly unknown[]): string[] {
  const latest = new Map<string, number>();
  for (const brew of storedBrews) {
    if (!isStoredObject(brew)) {
      continue;
    }
    const uuid = field(brew, 'vessel', '');
    if (typeof uuid !== 'string' || uuid === '') {
      continue;
    }
    const config = field(brew, 'config', null) as {
      unix_timestamp?: unknown;
    } | null;
    const at = Number(config?.unix_timestamp);
    const time = Number.isFinite(at) ? at : -Infinity;
    if (!latest.has(uuid) || time > latest.get(uuid)) {
      latest.set(uuid, time);
    }
  }
  return [...latest].sort((a, b) => b[1] - a[1]).map(([uuid]) => uuid);
}

/** The current vessels in the sort of their list, which the chooser keeps. */
export function vesselsInListOrder<V extends ChoosableVessel>(
  vessels: readonly V[],
  usage: ReadonlyMap<string, EquipmentUsage>,
  order: ISettings['vessel_list_order'],
): V[] {
  const open = vesselLists(vessels).open;
  switch (order.sort) {
    case 'own':
      return inOwnOrder(open);
    case 'name':
      return order.reversed ? open.reverse() : open;
    default:
      return sortedByUse(open, usage, order.sort, order.reversed);
  }
}

export interface VesselChoices<V> {
  /** "Last used with this method": up to three current vessels. */
  readonly recent: V[];
  /** "All": the other current vessels in the list's sort. */
  readonly all: V[];
}

/**
 * The sections of the vessel chooser. A vessel stands once, so the chosen
 * one stays ticked where it is; an archived vessel of the brew stays at the
 * end of "All" instead of disappearing.
 */
export function vesselChoices<V extends ChoosableVessel>(
  vessels: readonly V[],
  recentUuids: readonly string[],
  chosen: string,
  usage: ReadonlyMap<string, EquipmentUsage>,
  order: ISettings['vessel_list_order'],
): VesselChoices<V> {
  const listed = vesselsInListOrder(vessels, usage, order);
  const byUuid = new Map(listed.map((vessel) => [vessel.config.uuid, vessel]));
  const recent = recentUuids
    .map((uuid) => byUuid.get(uuid))
    .filter((vessel): vessel is V => vessel !== undefined)
    .slice(0, RECENT_VESSELS);
  const inRecent = new Set(recent.map((vessel) => vessel.config.uuid));
  const all = listed.filter((vessel) => !inRecent.has(vessel.config.uuid));
  const archived = vessels.find(
    (vessel) => isArchived(vessel) && vessel.config.uuid === chosen,
  );
  return { recent, all: archived ? [...all, archived] : all };
}

/**
 * The vessel a new brew starts with for its method: the one used last with
 * that method while it is current, else none ('').
 */
export function vesselOfMethod(
  recentUuids: readonly string[],
  vessels: readonly Pick<ChoosableVessel, 'finished' | 'config'>[],
): string {
  const current = new Set(
    vessels
      .filter((vessel) => !isArchived(vessel))
      .map((vessel) => vessel.config.uuid),
  );
  return recentUuids.find((uuid) => current.has(uuid)) ?? '';
}

/**
 * Why the vessel was subtracted from the scale or not: `tared_start` when
 * the app tared the scale in this brew while it showed more than 0 g, so the
 * vessel no longer weighs in; `tared` when scale minus vessel is 0 g or less;
 * undefined without a vessel.
 */
export type BeverageNote = 'subtracted' | 'tared_start' | 'tared' | undefined;

export interface BeverageFromScale {
  readonly quantity: number;
  readonly note: BeverageNote;
}

/**
 * "Take the beverage quantity from the scale": the scale less the empty
 * vessel, unless the scale was tared with the vessel on it. Never below 0.
 */
export function beverageFromScale(
  scale: number,
  vesselWeight: number,
  taredWithLoad: boolean,
): BeverageFromScale {
  const shown = Math.max(scale, 0);
  if (!(vesselWeight > 0)) {
    return { quantity: shown, note: undefined };
  }
  if (taredWithLoad) {
    return { quantity: shown, note: 'tared_start' };
  }
  if (scale - vesselWeight <= 0) {
    return { quantity: shown, note: 'tared' };
  }
  return { quantity: scale - vesselWeight, note: 'subtracted' };
}

/**
 * The sections of the chooser while searching: every vessel with a word of
 * its name starting with `query` under "All", in the order of the sections;
 * without a query the sections as they are.
 */
export function vesselChoicesMatching<V extends ChoosableVessel>(
  choices: VesselChoices<V>,
  query: string,
): VesselChoices<V> {
  if (query.trim() === '') {
    return choices;
  }
  return {
    recent: [],
    all: [...choices.recent, ...choices.all].filter((vessel) =>
      nameMatches(vessel.name, query),
    ),
  };
}
