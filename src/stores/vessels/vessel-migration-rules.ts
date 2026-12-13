import { gramsOfText } from '../brews/brew-bean-form-rules';
import { weightOnlyName } from './vessel-rules';

/**
 * Brews up to now kept their vessel as name and weight of their own. The
 * data update moves them into the list of vessels: brews with the same name
 * (without the spaces around it, upper and lower case told apart) and the
 * same weight share one vessel, and every brew keeps only its uuid.
 */

/** A brew as it is stored, with the fields of the vessel from before. */
export interface VesselBrew {
  vessel?: unknown;
  vessel_name?: unknown;
  vessel_weight?: unknown;
}

/** A vessel as it is stored. */
export interface StoredVessel {
  config?: { uuid?: unknown };
  name?: unknown;
  weight?: unknown;
  finished?: unknown;
  sort_index?: unknown;
}

/** A vessel the update adds. */
export interface NewVessel {
  name: string;
  weight: number;
  sort_index: number;
}

/**
 * The vessel a brew kept as its own name and weight; undefined when both
 * are empty. A weight typed as text, '238,5' or '238.5', is a number; a
 * vessel with a weight only is named by it, '238.5 g' in every language,
 * and shown by its weight only, in the language of the app (vesselLabel).
 */
export function legacyVesselOf(
  brew: VesselBrew,
): { name: string; weight: number } | undefined {
  const typed = brew.vessel_name;
  const name =
    typeof typed === 'string' || typeof typed === 'number'
      ? String(typed).trim()
      : '';
  const weight = gramsOfText(brew.vessel_weight as string | number);
  if (name === '' && weight === 0) {
    return undefined;
  }
  return { name: name === '' ? weightOnlyName(weight) : name, weight };
}

/** Whether the brew still has the fields of the vessel from before. */
export function hasLegacyVessel(brew: unknown): brew is VesselBrew {
  return (
    brew !== null &&
    typeof brew === 'object' &&
    (Object.hasOwn(brew, 'vessel_name') || Object.hasOwn(brew, 'vessel_weight'))
  );
}

function keyOf(vessel: { name: string; weight: number }): string {
  return `${vessel.weight}\u0000${vessel.name}`;
}

/**
 * The uuid of each stored vessel by name and weight. Of several with the
 * same, the first one that is not archived, else the first.
 */
function vesselsByKey(vessels: readonly unknown[]): Map<string, string> {
  const byKey = new Map<string, string>();
  const open = new Set<string>();
  for (const vessel of vessels as (StoredVessel | null)[]) {
    const uuid = vessel?.config?.uuid;
    if (typeof uuid !== 'string' || uuid === '') {
      continue;
    }
    const key = keyOf({
      name: typeof vessel.name === 'string' ? vessel.name.trim() : '',
      weight: gramsOfText(vessel.weight as number),
    });
    const isOpen = vessel.finished !== true;
    if (!byKey.has(key) || (isOpen && !open.has(key))) {
      byKey.set(key, uuid);
      if (isOpen) {
        open.add(key);
      }
    }
  }
  return byKey;
}

function storedUuids(vessels: readonly unknown[]): Set<unknown> {
  const uuids = new Set<unknown>();
  for (const vessel of vessels as (StoredVessel | null)[]) {
    const uuid = vessel?.config?.uuid;
    if (typeof uuid === 'string' && uuid !== '') {
      uuids.add(uuid);
    }
  }
  return uuids;
}

/**
 * The vessels to add for the brews with a vessel of their own that no
 * stored vessel has, each once, in the order of the first brew with it,
 * placed after the stored ones in the own order. A brew that already points
 * at a stored vessel needs none.
 */
export function vesselsToAdd(
  brews: readonly unknown[],
  vessels: readonly unknown[],
): NewVessel[] {
  const known = vesselsByKey(vessels);
  const uuids = storedUuids(vessels);
  let next =
    Math.max(
      -1,
      ...(vessels as (StoredVessel | null)[]).map((vessel) =>
        typeof vessel?.sort_index === 'number' &&
        Number.isFinite(vessel.sort_index)
          ? vessel.sort_index
          : -1,
      ),
    ) + 1;
  const added = new Map<string, NewVessel>();
  for (const brew of brews) {
    if (!hasLegacyVessel(brew) || uuids.has(brew.vessel)) {
      continue;
    }
    const vessel = legacyVesselOf(brew);
    if (vessel === undefined) {
      continue;
    }
    const key = keyOf(vessel);
    if (!known.has(key) && !added.has(key)) {
      added.set(key, { ...vessel, sort_index: next++ });
    }
  }
  return [...added.values()];
}

/**
 * Points each brew with a vessel of its own at the stored vessel of that
 * name and weight and takes its own fields away; a brew that points at a
 * stored vessel keeps it, one without a vessel gets the empty uuid of a new
 * brew. A brew whose vessel is not stored stays as it is, and one whose
 * weight is no number keeps it, so nothing of it is lost. Changes the brews in place and returns how many
 * changed.
 */
export function assignVessels(
  brews: unknown[],
  vessels: readonly unknown[],
): number {
  const known = vesselsByKey(vessels);
  const uuids = storedUuids(vessels);
  let changed = 0;
  for (const brew of brews) {
    if (!hasLegacyVessel(brew)) {
      continue;
    }
    const before = brew.vessel;
    if (!uuids.has(brew.vessel)) {
      const vessel = legacyVesselOf(brew);
      if (vessel !== undefined) {
        const uuid = known.get(keyOf(vessel));
        if (uuid === undefined) {
          continue;
        }
        brew.vessel = uuid;
      } else if (typeof brew.vessel !== 'string') {
        brew.vessel = '';
      }
    }
    const keepsWeight = isUnreadableWeight(brew.vessel_weight);
    if (
      brew.vessel === before &&
      !Object.hasOwn(brew, 'vessel_name') &&
      keepsWeight
    ) {
      continue;
    }
    delete brew.vessel_name;
    if (!keepsWeight) {
      delete brew.vessel_weight;
    }
    changed++;
  }
  return changed;
}

/**
 * A weight typed that is no number of grams, 'ca. 300' or -3. The vessel
 * takes 0 g for it, so the brew keeps what was typed (no silent loss).
 */
export function isUnreadableWeight(weight: unknown): boolean {
  if (typeof weight !== 'string' && typeof weight !== 'number') {
    return false;
  }
  const text = String(weight).trim();
  return (
    text !== '' &&
    gramsOfText(text) === 0 &&
    Number(text.replace(/,/g, '.')) !== 0
  );
}
