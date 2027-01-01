import { IManageBrewParameter } from '../../interfaces/parameter/iManageBrewParameter';
import { IVessel } from '../../interfaces/vessel/iVessel';
import { ListSegment } from '../core/archive-list';
import { archiveLists, isArchived, nameOrder } from '../core/archive-rules';
import { DeepReadonly } from '../core/read-only';
import { field, isStoredObject } from '../core/stored-entry-fields';

/** Rules about the list of vessels, as pure functions of store data. */

type VesselFields<K extends keyof IVessel> = Pick<DeepReadonly<IVessel>, K>;

/** The place in the own order; a damaged one goes last. */
function place(vessel: VesselFields<'sort_index'>): number {
  return Number.isFinite(vessel.sort_index) ? vessel.sort_index : Infinity;
}

/**
 * The current and the archived vessels, each by name in the order of the
 * language.
 */
export function vesselLists<V extends VesselFields<'name' | 'finished'>>(
  vessels: readonly V[],
): Record<ListSegment, V[]> {
  return archiveLists(vessels, isArchived);
}

/** A copy in the own order of the list ("Custom sort"); equal places by name. */
export function inOwnOrder<V extends VesselFields<'name' | 'sort_index'>>(
  vessels: readonly V[],
): V[] {
  return [...vessels].sort((a, b) => place(a) - place(b) || nameOrder(a, b));
}

/** The place of a new vessel: after all others. */
export function nextSortIndex(
  vessels: readonly VesselFields<'sort_index'>[],
): number {
  return vessels.reduce(
    (next, vessel) =>
      Number.isFinite(vessel.sort_index)
        ? Math.max(next, vessel.sort_index + 1)
        : next,
    0,
  );
}

/**
 * The new places once the vessel at `from` of `ordered` (the list in its own
 * order) moved to `to`: each vessel gets its position, and only those whose
 * place changes are returned, by uuid.
 */
export function movedSortIndexes(
  ordered: readonly (VesselFields<'sort_index'> & {
    readonly config: { readonly uuid: string };
  })[],
  from: number,
  to: number,
): Map<string, number> {
  const moved = [...ordered];
  if (from < 0 || from >= moved.length || to < 0 || to >= moved.length) {
    return new Map();
  }
  const [vessel] = moved.splice(from, 1);
  moved.splice(to, 0, vessel);
  const changes = new Map<string, number>();
  moved.forEach((entry, index) => {
    if (entry.sort_index !== index) {
      changes.set(entry.config.uuid, index);
    }
  });
  return changes;
}

interface PreparationFields {
  readonly finished: boolean;
  readonly use_custom_parameters: boolean;
  readonly manage_parameters: Pick<IManageBrewParameter, 'vessel'>;
}

/**
 * Whether the profile lists the vessels: as soon as there is one, or the
 * field "Vessel" is on for a current preparation method. No switch of its
 * own.
 */
export function vesselsSectionShown(
  vessels: readonly unknown[],
  preparations: readonly PreparationFields[],
  settings: {
    readonly manage_parameters: Pick<IManageBrewParameter, 'vessel'>;
  },
): boolean {
  return (
    vessels.length > 0 ||
    preparations.some(
      (preparation) =>
        !preparation.finished &&
        // The own fields of a method, else the general ones, as the form.
        (preparation.use_custom_parameters === true
          ? preparation.manage_parameters
          : settings.manage_parameters
        ).vessel === true,
    )
  );
}

/**
 * Copies of the stored brews whose vessel is one of `from`, pointing at
 * `to` instead. With `to` '' they are left without a vessel, as deleting one
 * leaves them. Other brews are not returned.
 */
export function brewsWithVesselChanged(
  storedBrews: readonly unknown[],
  from: ReadonlySet<string>,
  to: string,
): Record<string, unknown>[] {
  const changed: Record<string, unknown>[] = [];
  for (const brew of storedBrews) {
    if (isStoredObject(brew) && from.has(field(brew, 'vessel', '') as string)) {
      changed.push({ ...structuredClone(brew), vessel: to });
    }
  }
  return changed;
}

/**
 * The preparation methods of `storedBrews` (the brews with one vessel) with
 * their name and the number of brews of each, most first; equal ones in the
 * order of their first brew. Brews without a method, or with one that is
 * not in `preparations`, are not counted.
 */
export function preparationCounts(
  storedBrews: readonly unknown[],
  preparations: readonly {
    readonly config: { readonly uuid: string };
    readonly name: string;
  }[],
): { readonly uuid: string; readonly name: string; readonly brews: number }[] {
  const names = new Map(
    preparations.map((preparation) => [
      preparation.config.uuid,
      preparation.name,
    ]),
  );
  const counts = new Map<string, number>();
  for (const brew of storedBrews) {
    if (!isStoredObject(brew)) {
      continue;
    }
    const uuid = field(brew, 'method_of_preparation', '');
    if (typeof uuid === 'string' && names.has(uuid)) {
      counts.set(uuid, (counts.get(uuid) ?? 0) + 1);
    }
  }
  return [...counts]
    .map(([uuid, brews]) => ({ uuid, name: names.get(uuid) ?? '', brews }))
    .sort((a, b) => b.brews - a.brews);
}

/** The empty weight of a vessel in grams; none, or no weight above 0, is 0. */
export function vesselGrams(
  vessel: { readonly weight?: unknown } | undefined,
): number {
  const weight = Number(vessel?.weight);
  return Number.isFinite(weight) && weight > 0 ? weight : 0;
}

/** How the parts of the line below a vessel's name are worded. */
export interface VesselWords {
  /** "238 g", or "238 grams" as said. */
  readonly grams: (value: number) => string;
  readonly brews: (count: number) => string;
}

/**
 * The line below the name of a vessel card: "238 g · 312 brews ·
 * today", each part only when known; no empty weight is no part, nor one
 * the vessel is shown by already (`vesselLabel`).
 */
export function vesselSubline(
  vessel: VesselFields<'name' | 'weight'>,
  brews: number,
  lastUsed: string | undefined,
  words: VesselWords,
): string[] {
  return [
    vesselLabel(vessel, words.grams).weight,
    brews > 0 ? words.brews(brews) : '',
    lastUsed ?? '',
  ].filter((part) => part !== '');
}

/** The name the data update gives a vessel with a weight only: "238.5 g". */
export function weightOnlyName(grams: number): string {
  return `${grams} g`;
}

/** Whether a vessel has no name of its own, as one the data update named by its weight. */
export function isUnnamedVessel(vessel: {
  readonly name?: unknown;
  readonly weight?: unknown;
}): boolean {
  const weight = vesselGrams(vessel);
  const name = typeof vessel.name === 'string' ? vessel.name.trim() : '';
  return name === '' || (weight > 0 && name === weightOnlyName(weight));
}

/** A vessel as it is shown: its name, and its empty weight with "g" or ''. */
export interface VesselLabel {
  readonly name: string;
  readonly weight: string;
}

/**
 * A vessel as its field, chooser, list and brews show it: the
 * name and the empty weight with "g" (`grams`, in the language of the app).
 * A vessel without a name, or named by its weight in the data update,
 * shows its weight only, once; one without a weight its name only.
 */
export function vesselLabel(
  vessel: { readonly name?: unknown; readonly weight?: unknown },
  grams: (value: number) => string,
): VesselLabel {
  const weight = vesselGrams(vessel);
  if (weight > 0 && isUnnamedVessel(vessel)) {
    return { name: grams(weight), weight: '' };
  }
  const name = typeof vessel.name === 'string' ? vessel.name.trim() : '';
  return { name, weight: weight > 0 ? grams(weight) : '' };
}

/** A vessel in one line: "Hario jug · 238 g", "182 g" or "Hario jug". */
export function vesselText(
  vessel: { readonly name?: unknown; readonly weight?: unknown },
  grams: (value: number) => string,
): string {
  const label = vesselLabel(vessel, grams);
  return label.weight === ''
    ? label.name
    : `${label.name}\u00a0· ${label.weight}`;
}

/**
 * The empty weight typed into the vessel form, in grams with a
 * decimal comma or point and at most one decimal, spaces left out; an empty
 * field is no weight (0). Anything else is undefined, so the form says so
 * instead of storing a guess: "1.020" may mean thousands, "238,46" is finer
 * than a scale weighs.
 */
export function parseVesselWeight(text: string): number | undefined {
  const typed = text.replace(/\s/g, '');
  if (typed === '') {
    return 0;
  }
  const parts = /^(\d+)(?:[.,](\d))?$/.exec(typed);
  return parts ? Number(`${parts[1]}.${parts[2] ?? '0'}`) : undefined;
}

/**
 * The current vessel named as `name` is typed, without the spaces around
 * it and upper or lower case; none for an empty name. `except`: the uuid of
 * the vessel being edited, which is not one "already in the list".
 */
export function vesselNamed<
  V extends VesselFields<'name' | 'finished'> & {
    readonly config: { readonly uuid: string };
  },
>(vessels: readonly V[], name: string, except?: string): V | undefined {
  const wanted = name.trim();
  if (wanted === '') {
    return undefined;
  }
  return vessels.find(
    (vessel) =>
      !isArchived(vessel) &&
      vessel.config.uuid !== except &&
      vessel.name.trim().localeCompare(wanted, undefined, {
        sensitivity: 'accent',
      }) === 0,
  );
}
