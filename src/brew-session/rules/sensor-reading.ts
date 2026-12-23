import type { Pressure } from '../../classes/devices/pressureBluetoothDevice';

/** What a sensor or a machine reports at once: a pressure or a temperature, and the one before it. */
export type SensorReading = Readonly<Pressure>;

/** In bar. No espresso machine gets there. */
const HIGHEST_PRESSURE = 15;

/**
 * A pressure as a brew takes it: one that no machine reaches, like the 451 bar
 * a sensor reports now and then, is an error and counts as none. The value
 * before it stays as it was reported.
 */
export function plausiblePressure({
  actual,
  old,
}: SensorReading): SensorReading {
  return { actual: actual > HIGHEST_PRESSURE ? 0 : actual, old };
}
