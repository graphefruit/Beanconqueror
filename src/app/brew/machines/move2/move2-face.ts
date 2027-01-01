import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import {
  positiveDecimal,
  typedDecimal,
} from '../../../../stores/core/number-text';
import type { MachineFaces } from '../machine-face';
import { newParams } from '../new-params';

const { MOVE2 } = PreparationDeviceType;

export const MOVE2_FACE: MachineFaces[PreparationDeviceType.MOVE2] = {
  first: (taken) => taken ?? newParams(MOVE2),
  stop: (params) => ({
    now: { weight: positiveDecimal(params.stopAtWeight) },
    write: ({ weight }) => ({ ...params, stopAtWeight: weight }),
  }),
  awayCheck: 'PREPARATION_DEVICE.TYPE_MOVE2.AWAY_CHECK',
};

/** Seconds, as the machine takes them for the pause of its preinfusion. */
const SHORTEST_PAUSE = 0.1;
const LONGEST_PAUSE = 30;

/**
 * When the pause of the preinfusion begins or how long it lasts, by what was typed: cut to
 * tenths and within the limits, the shortest for what is no number.
 */
export function pauseSeconds(typed: number | string): number {
  const seconds = typeof typed === 'string' ? typedDecimal(typed) : typed;
  const tenths = Math.floor(seconds * 10) / 10;
  return Number.isNaN(tenths)
    ? SHORTEST_PAUSE
    : Math.min(Math.max(tenths, SHORTEST_PAUSE), LONGEST_PAUSE);
}
