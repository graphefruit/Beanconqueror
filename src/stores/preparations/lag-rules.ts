import { field, isStoredObject } from '../core/stored-entry-fields';

/**
 * How the lag of a machine is doing, for showing it: read from the shots
 * already stored, nothing learned or written here. How the lag is learned
 * stays where it is.
 */

/** A shot within this many grams of its target hit it. */
export const LAG_BAND_G = 0.5;

export type LagState = 'learning' | 'settled' | 'unstable' | 'fixed';

export interface LagSummary {
  readonly state: LagState;
  /** All shots read. */
  readonly shots: number;
  /** Of the last ten, those within the band. */
  readonly within: number;
  /** Mean miss of the last ten, in grams to one decimal. */
  readonly mean: number;
}

/**
 * The state of a lag from the misses of its shots, oldest first: still
 * learning below three shots, settled when the last five are within the
 * band, unstable when the last ten spread more than 1 g, else still
 * learning. A lag the user set is fixed.
 */
export function lagState(
  misses: readonly number[],
  fixed: boolean,
): LagSummary {
  const shots = misses.filter((miss) => Number.isFinite(miss));
  const last10 = shots.slice(-10);
  const last5 = shots.slice(-5);
  const inBand = (miss: number) => Math.abs(miss) <= LAG_BAND_G;
  const spread =
    last10.length > 0 ? Math.max(...last10) - Math.min(...last10) : 0;
  const mean =
    last10.length > 0
      ? last10.reduce((sum, miss) => sum + miss, 0) / last10.length
      : 0;
  let state: LagState = 'learning';
  if (fixed) {
    state = 'fixed';
  } else if (shots.length >= 3 && last5.length === 5 && last5.every(inBand)) {
    state = 'settled';
  } else if (shots.length >= 3 && spread > 1) {
    state = 'unstable';
  }
  return {
    state,
    shots: shots.length,
    within: last10.filter(inBand).length,
    mean: Math.round(mean * 10) / 10,
  };
}

function numberField(brew: Record<string, unknown>, key: string): number {
  const value = field(brew, key, 0);
  return typeof value === 'number' ? value : 0;
}

/**
 * How far each stored shot of method `preparationUuid` missed its target
 * weight, in grams, oldest first; with `program` ("P1", "P2", "P3", "M")
 * only the shots of that program. A shot without target or weight is no
 * shot of stopping by weight.
 */
export function lagShots(
  storedBrews: readonly unknown[],
  preparationUuid: string,
  program?: string,
): number[] {
  const shots: { at: number; miss: number }[] = [];
  for (const brew of storedBrews) {
    if (
      !isStoredObject(brew) ||
      field(brew, 'method_of_preparation', '') !== preparationUuid ||
      (program !== undefined && field(brew, 'pressure_profile', '') !== program)
    ) {
      continue;
    }
    const target = numberField(brew, 'desired_beverage_quantity');
    const weight = numberField(brew, 'brew_beverage_quantity');
    if (target <= 0 || weight <= 0) {
      continue;
    }
    const at =
      (field(brew, 'config', null) as { unix_timestamp?: number } | null)
        ?.unix_timestamp ?? 0;
    shots.push({ at, miss: Math.round((weight - target) * 100) / 100 });
  }
  return shots.sort((a, b) => a.at - b.at).map((shot) => shot.miss);
}
