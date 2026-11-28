import {
  FlowChangeEvent,
  WeightChangeEvent,
} from '../../classes/devices/bluetoothDevice';
import { RefractometerReading } from '../../classes/devices/refractometerBluetoothDevice';

/**
 * Pressure and temperature devices send at most every 100 ms; readings of a
 * scale, which can send far more often, reach the signals at the same rate.
 */
export const READING_INTERVAL_MS = 100;

export interface WeightReading {
  readonly actual: number;
  readonly stable: boolean;
}

/** A weight with the time it was weighed, as the flow is drawn from. */
export interface FlowReading extends WeightReading {
  readonly smoothed: number;
  /** Milliseconds since the epoch. */
  readonly time: number;
}

export function weightReading(event: WeightChangeEvent): WeightReading {
  return { actual: event.actual, stable: event.stable };
}

/** A scale repeats its weight while nothing changes on it. */
export function sameWeight(a: WeightReading, b: WeightReading): boolean {
  return a.actual === b.actual && a.stable === b.stable;
}

export function flowReading(event: FlowChangeEvent): FlowReading {
  return {
    actual: event.actual,
    stable: event.stable,
    smoothed: event.smoothed,
    time: event.date.getTime(),
  };
}

export function refractometerReading(
  reading: RefractometerReading,
): RefractometerReading {
  return { tds: reading.tds, temp: reading.temp };
}

/** Milliseconds until the next reading may be written; 0 for now. */
export function readingDelay(lastWrite: number, now: number): number {
  return Math.max(0, lastWrite + READING_INTERVAL_MS - now);
}
