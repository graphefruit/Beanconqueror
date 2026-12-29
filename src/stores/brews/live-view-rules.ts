/**
 * The live view of a brew when "Start" opens it as a full screen,
 * which values its measure row shows and which device delivers each of them.
 */

import {
  somethingDelivers,
  type SourceDevice,
  type Suppliers,
} from '../../brew-session/rules/measure-sources';
import type { BrewBarPhase } from '../../interfaces/brew/brew-bar';
import { numberText } from '../core/number-text';

/** A value that the devices send. */
export type MeasuredValue = 'weight' | 'flow' | 'pressure' | 'temperature';

/** A value of the measure row; the time always stands beside the first. */
export type LiveValue = MeasuredValue | 'dripTime';

/** The values that came together. */
export type LiveReading = Readonly<Partial<Record<MeasuredValue, number>>>;

export interface LiveMeasureRow {
  /** The big value left of the time, null without a device. */
  readonly main: LiveValue | null;
  /** Up to four smaller values below. */
  readonly side: readonly LiveValue[];
}

/** Which device delivers a value, by its name. */
export interface LiveSource {
  readonly value: Exclude<MeasuredValue, 'flow'>;
  readonly name: string;
}

/**
 * Whether "Start" opens the live view: with the setting "Maximize real-time
 * graph on timer start", not when it is open already, never in the barista
 * mode, and only when a device delivers values.
 */
export function liveViewOnStart(
  _suppliers: Suppliers,
  _view: {
    readonly maximize: boolean;
    readonly barista: boolean;
    readonly shown: boolean;
  },
): boolean {
  return (
    _view.maximize &&
    !_view.barista &&
    !_view.shown &&
    somethingDelivers(_suppliers)
  );
}

/**
 * Whether the graph of the form has nothing to draw. A device counts also while
 * it is away: the buttons above would change under a finger.
 */
export function graphIsEmpty(
  _suppliers: Suppliers,
  _brew: {
    /** An edited brew has a graph. */
    readonly stored: boolean;
    readonly recorded: boolean;
  },
): boolean {
  return !somethingDelivers(_suppliers) && !_brew.stored && !_brew.recorded;
}

/**
 * The weight first, without a scale the next value there is. Below it flow,
 * pressure and temperature, and the coffee extraction time once the first
 * drip is taken.
 */
export function liveMeasureRow(
  _suppliers: Suppliers,
  _dripTaken: boolean,
): LiveMeasureRow {
  const from = { ..._suppliers, flow: _suppliers.weight };
  const values: LiveValue[] = (
    ['weight', 'flow', 'pressure', 'temperature'] as const
  ).filter((_value) => from[_value] !== null);
  if (_dripTaken && from.weight !== null) {
    values.push('dripTime');
  }
  const [main = null, ...side] = values;
  return { main, side: side.slice(0, 4) };
}

/** The names of who delivers weight, pressure and temperature. */
export function liveSources(
  _suppliers: Suppliers,
  _names: Readonly<Partial<Record<SourceDevice, string>>>,
): LiveSource[] {
  return (['weight', 'pressure', 'temperature'] as const).flatMap((value) => {
    const name = _names[_suppliers[value]];
    return name ? [{ value, name }] : [];
  });
}

/**
 * A reading of the measure row as it stands there: weight, flow and pressure
 * with one decimal, the temperature with at most one; a dash while
 * there is none.
 */
export function liveReadingText(
  _value: MeasuredValue,
  _reading: unknown,
  _language: string,
): string {
  const reading = typeof _reading === 'string' ? Number(_reading) : _reading;
  if (typeof reading !== 'number' || !Number.isFinite(reading)) {
    return '–';
  }
  return numberText(reading, _language, {
    max: 1,
    min: _value === 'temperature' ? 0 : 1,
    grouping: false,
  });
}

/** The coffee extraction time: the seconds since the first drip. */
export function liveDripSeconds(
  _brewSeconds: number,
  _firstDripSeconds: number | undefined,
): number | undefined {
  if (!_firstDripSeconds || _firstDripSeconds <= 0) {
    return undefined;
  }
  return Math.max(0, _brewSeconds - _firstDripSeconds);
}

/**
 * "Recording · 0:24 · Live ›" at the top of the form: while the brew runs
 * with a device that delivers values and the live view is closed.
 */
export function liveRecordingRow(
  _suppliers: Suppliers,
  _phase: BrewBarPhase,
  _liveOpen: boolean,
): boolean {
  return _phase === 'running' && !_liveOpen && somethingDelivers(_suppliers);
}
