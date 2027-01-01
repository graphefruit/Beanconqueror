import { BluetoothTypes, ScaleType } from '../../classes/devices/types';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { KnownDevicePlatform } from '../../interfaces/settings/iKnownBluetoothDevice';
import { IDrinkScale } from '../../interfaces/settings/iScaleSetup';
import { connectsHere, storedKnownDevices } from './known-device-rules';
import {
  brandCommandDelay,
  isObject,
  readSetups,
  sameId,
  scaleFor,
  ScaleSetupSettings,
  ScaleSetupValues,
  scaleTypeOf,
  setupOf,
  setupValues,
} from './scale-role-rules';
import { storedValues, valuesOrGlobal } from './scale-value-rules';
import type { SettingsPatch } from './settings-rules';

/** A scale that can weigh the drink of a filter brew. */
export interface DrinkScale {
  /** `borrowed`: set up for other brews; `own`: chosen by the user for this. */
  readonly way: 'borrowed' | 'own';
  readonly id: string;
  readonly type: ScaleType | null;
  readonly values: ScaleSetupValues;
}

/** The stored entry as far as it can be used; undefined for none or a broken one. */
function storedDrinkScale(raw: unknown): IDrinkScale | undefined {
  if (!isObject(raw) || typeof raw.id !== 'string' || raw.id === '') {
    return undefined;
  }
  const entry = { id: raw.id, ...storedValues(raw) };
  // It has no "stay connected" of its own.
  delete entry.stay_connected;
  return entry;
}

function isKnownScale(settings: ScaleSetupSettings, id: string): boolean {
  return (
    storedKnownDevices(settings).some(
      (entry) => entry.kind === BluetoothTypes.SCALE && sameId(entry.id, id),
    ) || setupOf(readSetups(settings), id) !== undefined
  );
}

/** The scale that weighs a filter brew. */
export function filterScale(settings: ScaleSetupSettings) {
  return scaleFor(PREPARATION_STYLE_TYPE.POUR_OVER, readSetups(settings));
}

/** Whether a scale has two cells and so gives two weights by itself. */
export function hasTwoCells(settings: ScaleSetupSettings, id: string): boolean {
  return scaleTypeOf(settings, id) === ScaleType.TIMEMORESCALE;
}

/** A scale is set up for filter and has one weight only, so a second one makes sense. */
export function takesDrinkScale(settings: ScaleSetupSettings): boolean {
  const filter = filterScale(settings);
  return filter !== undefined && !hasTwoCells(settings, filter.id);
}

/**
 * The scales that can weigh the drink of a filter brew, the borrowed one
 * first: the scale that is set up but does not weigh filter, and the user's
 * own second one. One that is both is the own one, with the values of its
 * role. An own one that weighs filter itself does not count as long as it does.
 */
export function drinkScaleWays(
  settings: ScaleSetupSettings,
): readonly DrinkScale[] {
  const filter = filterScale(settings);
  if (!filter || !takesDrinkScale(settings)) {
    return [];
  }
  const stored = storedDrinkScale(settings.drink_scale);
  const own =
    stored && !sameId(stored.id, filter.id) && isKnownScale(settings, stored.id)
      ? stored
      : undefined;
  const other = readSetups(settings).find(
    (setup) => !sameId(setup.id, filter.id),
  );
  const ownHasRole = !!own && !!other && sameId(own.id, other.id);
  const ways: DrinkScale[] = [];
  if (other && !ownHasRole) {
    ways.push({
      way: 'borrowed',
      id: other.id,
      type: scaleTypeOf(settings, other.id),
      values: setupValues(settings, other.id),
    });
  }
  if (own) {
    ways.push({
      way: 'own',
      id: own.id,
      type: scaleTypeOf(settings, own.id),
      values: ownHasRole
        ? setupValues(settings, own.id)
        : valuesOrGlobal(settings, own),
    });
  }
  return ways;
}

/** A patch is merged into what is stored, so a value left out is named to go. */
function entryPatch(entry: IDrinkScale | undefined): SettingsPatch {
  return {
    drink_scale: entry && {
      id: entry.id,
      command_delay: entry.command_delay,
      acaia_mode: entry.acaia_mode,
      acaia_heartbeat: entry.acaia_heartbeat,
    },
  };
}

/**
 * The fields to store once the scale `id` was chosen as the second one,
 * undefined for none: with the command delay of its brand, or as it is when
 * it was that one before. Undefined where it cannot be chosen, as it weighs
 * filter itself or is not known.
 */
export function drinkScalePatch(
  settings: ScaleSetupSettings,
  id: string | undefined,
): SettingsPatch | undefined {
  if (id === undefined) {
    return entryPatch(undefined);
  }
  const filter = filterScale(settings);
  if ((filter && sameId(filter.id, id)) || !isKnownScale(settings, id)) {
    return undefined;
  }
  const before = storedDrinkScale(settings.drink_scale);
  return entryPatch(
    before && sameId(before.id, id)
      ? before
      : {
          id,
          command_delay: brandCommandDelay(scaleTypeOf(settings, id) ?? ''),
        },
  );
}

/** The fields that store the entry `raw` again, as it was before a change. */
export function drinkScaleAgain(raw: unknown): SettingsPatch {
  return entryPatch(storedDrinkScale(raw));
}

/** The fields to store once the scale `id` is forgotten. */
export function withoutDrinkScale(
  settings: ScaleSetupSettings,
  id: string,
): SettingsPatch {
  const stored = storedDrinkScale(settings.drink_scale);
  return stored && sameId(stored.id, id) ? entryPatch(undefined) : {};
}

/** The second scale with its values set back; undefined without one. */
export function drinkScaleWithoutValues(
  raw: unknown,
): { patch: SettingsPatch; changed: number } | undefined {
  const stored = storedDrinkScale(raw);
  return (
    stored && {
      patch: entryPatch({ id: stored.id }),
      changed: Object.keys(stored).length - 1,
    }
  );
}

/**
 * Imported settings with the second scale of this phone; without one that
 * counts, the one of the backup if it is known there and not by another
 * platform (`platform`: this phone's). Comes after the known devices are
 * merged (`withDeviceKnownDevices`).
 */
export function withDeviceDrinkScale<T>(
  imported: T,
  device: unknown,
  platform: KnownDevicePlatform,
): T {
  const usable = (source: unknown, reach: KnownDevicePlatform) => {
    const entry = isObject(source) && storedDrinkScale(source.drink_scale);
    return entry &&
      storedKnownDevices(source).some(
        (known) =>
          known.kind === BluetoothTypes.SCALE &&
          sameId(known.id, entry.id) &&
          connectsHere(known, reach),
      )
      ? entry
      : undefined;
  };
  const entry = usable(device, '') ?? usable(imported, platform);
  if (!isObject(imported) || (!entry && !('drink_scale' in imported))) {
    return imported;
  }
  const merged: Record<string, unknown> = { ...imported, drink_scale: entry };
  if (!entry) {
    delete merged.drink_scale;
  }
  return merged as T;
}
