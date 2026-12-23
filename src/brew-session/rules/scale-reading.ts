import type { Weight } from '../../classes/devices/bluetoothDevice';
import { roundedNumber } from '../../stores/core/rounded-number';

/** What a scale reports at once, in grams: the weight and the one before it, both also smoothed. */
export type ScaleReading = Readonly<Weight>;

/** A reading to tenths of a gram, as a brew records it. What is missing counts as 0. */
export function inTenths(reading: Partial<ScaleReading>): ScaleReading {
  return {
    actual: roundedNumber(reading.actual, 1),
    old: roundedNumber(reading.old, 1),
    smoothed: roundedNumber(reading.smoothed, 1),
    oldSmoothed: roundedNumber(reading.oldSmoothed, 1),
    notMutatedWeight: roundedNumber(reading.notMutatedWeight, 1),
  };
}
