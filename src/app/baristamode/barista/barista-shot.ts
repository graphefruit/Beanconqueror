import type { Shot } from '../../../brew-session/brew-session';
import { stoppedByWeight } from '../../../brew-session/rules/lag-lesson';
import BaristamodeBrew from '../../../classes/brew/baristamodeBrew';
import type { StopProgram } from '../../../stores/preparations/stop-weight-rules';

/** What the page says of the shot before, as it is stored. */
export interface LastShot {
  /** The one it is stored with; undefined for a place, which names none. */
  readonly program: StopProgram | undefined;
  readonly grams: number;
  /** On average. */
  readonly gramsPerSecond: number;
  readonly seconds: number;
  readonly millilitres: number;
}

/** What the session does not know of a shot in the barista mode. */
export interface BesideShot {
  readonly method: string;
  /** The weight of its program, 0 for none. */
  readonly target: number;
  /** The water that the machine has counted. */
  readonly millilitres: number;
  readonly withMilliseconds: boolean;
}

/** The shot as the barista mode stores it, without its graph. */
export function storedShotOf(
  { measured, program, flow }: Shot,
  { method, target, millilitres, withMilliseconds }: BesideShot,
): BaristamodeBrew {
  const { time, beverage = 0, temperature = 0 } = measured;
  return Object.assign(new BaristamodeBrew(), {
    brew_time: time?.seconds ?? 0,
    brew_time_milliseconds: withMilliseconds ? (time?.milliseconds ?? 0) : 0,
    brew_beverage_quantity: beverage,
    pressure_profile: program ?? '',
    desired_beverage_quantity: target,
    stopped_by_weight: stoppedByWeight(flow),
    brew_temperature: temperature,
    water_volume_intake: millilitres,
    method_of_preparation: method,
  } satisfies Partial<BaristamodeBrew>);
}
