import type { IBaristamodeBrew } from '../../interfaces/brew/iBaristamodeBrew';
import type { DeepReadonly } from '../core/read-only';
import { isStoredObject } from '../core/stored-entry-fields';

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
  /** The last five shots, or as many as there are: what "settled" looks at. */
  readonly recent: number;
  /** Of those, the ones within the band. */
  readonly recentWithin: number;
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
    recent: last5.length,
    recentWithin: last5.filter(inBand).length,
  };
}

/**
 * How far a shot of `weight` grams missed its target, in grams, below it with
 * a minus. Undefined where it had none, and where nobody has weighed the shot.
 */
export function targetMiss(target: number, weight: number): number | undefined {
  return target > 0 && weight > 0
    ? Math.round((weight - target) * 100) / 100
    : undefined;
}

/** What a shot tells about the lag of its program. */
export interface LagShot {
  /** "P1", "P2", "P3" or "M". */
  readonly program: string;
  /** Unix seconds. */
  readonly at: number;
  /** See targetMiss(). */
  readonly miss: number;
}

/** A number of a shot; one that is stored as text tells nothing about a lag. */
function numberOf(value: unknown): number {
  return typeof value === 'number' ? value : 0;
}

/**
 * What a stored shot of the barista mode tells about the lag: only one that
 * the weight stopped does. A shot stopped by hand or ended by its program says
 * nothing about it; older shots do not say how they ended.
 */
export function lagShotOf(
  shot: DeepReadonly<Partial<IBaristamodeBrew>>,
): LagShot | undefined {
  if (shot.stopped_by_weight !== true) {
    return undefined;
  }
  const miss = targetMiss(
    numberOf(shot.desired_beverage_quantity),
    numberOf(shot.brew_beverage_quantity),
  );
  if (miss === undefined) {
    return undefined;
  }
  const at = shot.config?.unix_timestamp ?? 0;
  return { program: shot.pressure_profile ?? '', at, miss };
}

/** The same of all shots of method `preparationUuid`, in stored order. */
export function lagShotsOf(
  shots: readonly unknown[],
  preparationUuid: string,
): LagShot[] {
  const told: LagShot[] = [];
  for (const entry of shots) {
    if (!isStoredObject(entry)) {
      continue;
    }
    const shot = entry as Partial<IBaristamodeBrew>;
    const lagShot =
      shot.method_of_preparation === preparationUuid && lagShotOf(shot);
    if (lagShot) {
      told.push(lagShot);
    }
  }
  return told;
}

/**
 * How far the shots of a program missed their target, oldest first: those made
 * at `since` (unix seconds) or later.
 */
export function missesOf(
  told: readonly LagShot[],
  program: string,
  since = 0,
): number[] {
  return told
    .filter((shot) => shot.program === program && shot.at >= since)
    .sort((a, b) => a.at - b.at)
    .map(({ miss }) => miss);
}

/**
 * Whether a lag differs from its start value as the page shows both, to two
 * decimals: only then is "Reset" offered.
 */
export function lagDiffers(seconds: number, reset: number): boolean {
  return Math.round(seconds * 100) !== Math.round(reset * 100);
}
