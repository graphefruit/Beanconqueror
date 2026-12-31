import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import type { IBaristamodeBrew } from '../../../../interfaces/brew/iBaristamodeBrew';
import {
  machineShots,
  programCells,
} from '../../../../stores/baristamode/barista-view-rules';
import { ingestShot } from '../../../../stores/baristamode/baristamode-brew.store';

/** The start of the day in milliseconds, in the time of the device. */
export const TODAY = new Date(2026, 11, 24).getTime();

/** Unix seconds: a time of a day in December, of this one if none is named. */
const at = (hour: number, minute: number, day = 24) =>
  new Date(2026, 11, day, hour, minute).getTime() / 1000;

/** A shot that its weight has stopped, `miss` grams beside the target of its program. */
function stored(
  pressure_profile: string,
  unix_timestamp: number,
  desired_beverage_quantity: number,
  miss: number,
  brew_time = 28,
): IBaristamodeBrew {
  return ingestShot(
    JSON.stringify({
      config: { uuid: `shot-${unix_timestamp}`, unix_timestamp },
      method_of_preparation: 'machine',
      pressure_profile,
      brew_time,
      brew_beverage_quantity: desired_beverage_quantity + miss,
      desired_beverage_quantity,
      stopped_by_weight: true,
    }),
  );
}

/** Those of an earlier day, a minute after one another. */
const before = (
  program: string,
  day: number,
  target: number,
  misses: readonly number[],
) => misses.map((miss, i) => stored(program, at(9, i, day), target, miss));

const SHOTS = machineShots(
  [
    ...before('P1', 23, 36, [0.1, 0.3, 0, -0.1, 0.2, 0.4]),
    ...before('P2', 23, 40, [0.9, 0.5]),
    ...before('P3', 12, 32, [0.2, -0.9, 1.1, 0.1, -0.8, 1.1]),
    stored('P2', at(7, 41), 40, 0.3, 31),
    stored('P1', at(7, 58), 36, -0.2, 27),
    stored('P1', at(8, 12), 36, 0.4, 29),
  ],
  'machine',
  TODAY,
);

/**
 * The programs of a machine as its page shows them: the lag of the first one has settled, that of
 * the second is still learning, that of the third varies, and the last one stops at no weight.
 */
export const CELLS = programCells(
  {
    type: PreparationDeviceType.SANREMO_YOU,
    url: 'http://machine',
    bluetoothId: '',
    bluetoothName: '',
    customParams: {
      stopAtWeightP1: 36,
      stopAtWeightP2: 40,
      stopAtWeightP3: 32,
      residualLagTimeP1: 0.8,
      residualLagTimeP2: 0.95,
    },
  },
  SHOTS,
);

/** Three shots, the newest first. */
export const ROWS = SHOTS.today;
