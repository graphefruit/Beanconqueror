import type { Shot } from '../../brew-session/brew-session';
import { stoppedByWeight } from '../../brew-session/rules/lag-lesson';
import type { SourceDevice } from '../../brew-session/rules/measure-sources';
import type { IBaristamodeBrew } from '../../interfaces/brew/iBaristamodeBrew';

/** Rules of what is stored of a shot of the barista mode, as pure functions. */

/**
 * Whether a shot whose scale was gone by its end keeps the last weight that came, although coffee
 * may have flowed since. Otherwise it counts as one that nobody has weighed.
 */
const KEEPS_WEIGHT_OF_LOST_SCALE = true;

/** What its page knows of a shot as that ends, and its session does not tell. */
export interface ShotAtItsEnd {
  /** The uuid of the method whose machine has pulled it. */
  readonly preparation: string;
  /**
   * Millilitres as the machine has reported them last. The graph can lack that: the report that
   * ends a shot without a scale is no sample of it any more.
   */
  readonly water: number;
  /** The devices of the shot that were gone by then, as MeasureSources says. */
  readonly away: readonly SourceDevice[];
}

/** Grams in the cup, 0 where nobody has weighed them. */
function gramsOf({ measured }: Shot, { away }: ShotAtItsEnd): number {
  const counts = KEEPS_WEIGHT_OF_LOST_SCALE || !away.includes('scale');
  return counts ? (measured.beverage ?? 0) : 0;
}

/**
 * The fields that a shot fills in; the others stay as the model begins. A value that nobody has
 * measured is stored as 0.
 */
export function shotFields(shot: Shot, end: ShotAtItsEnd) {
  const { measured, program, target, flow } = shot;
  return {
    brew_time: measured.time?.seconds ?? 0,
    brew_time_milliseconds: measured.time?.milliseconds ?? 0,
    brew_beverage_quantity: gramsOf(shot, end),
    desired_beverage_quantity: target?.grams ?? 0,
    stopped_by_weight: stoppedByWeight(flow),
    pressure_profile: program ?? '',
    brew_temperature: measured.temperature ?? 0,
    water_volume_intake: end.water,
    method_of_preparation: end.preparation,
  } satisfies Partial<IBaristamodeBrew>;
}
