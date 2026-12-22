/**
 * The live view of a brew when "Start" opens it as a full screen,
 * which values its measure row shows and which device delivers each of them.
 */

import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import type { BrewBarPhase } from '../../interfaces/brew/brew-bar';
import { numberText } from '../core/number-text';

/** What is connected for the brew. */
export interface LiveDevices {
  readonly scale: boolean;
  readonly pressure: boolean;
  readonly temperature: boolean;
  /** The connected machine, null without one. */
  readonly machine: PreparationDeviceType | null;
  readonly espresso: boolean;
}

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
  readonly value: LiveValue;
  readonly names: readonly string[];
}

export interface LiveDeviceNames {
  readonly scale?: string;
  readonly pressure?: string;
  readonly temperature?: string;
  readonly machine?: string;
}

/** A Meticulous weighs with its own load cell and has no thermometer. */
function machineDelivers(_machine: PreparationDeviceType | null) {
  const meticulous = _machine === PreparationDeviceType.METICULOUS;
  return {
    weight: meticulous,
    pressure: !!_machine,
    temperature: !!_machine && !meticulous,
  };
}

function delivered(_devices: LiveDevices) {
  const machine = machineDelivers(_devices.machine);
  const weight = _devices.scale || machine.weight;
  return {
    weight,
    flow: weight,
    pressure: _devices.espresso && (_devices.pressure || machine.pressure),
    temperature: _devices.temperature || machine.temperature,
  };
}

/**
 * Whether "Start" opens the live view: with the setting "Maximize real-time
 * graph on timer start", not when it is open already, never in the barista
 * mode, and only when a device delivers values; a pressure sensor alone only
 * for espresso.
 */
export function liveViewOnStart(
  _devices: LiveDevices,
  _view: {
    readonly maximize: boolean;
    readonly barista: boolean;
    readonly shown: boolean;
  },
): boolean {
  if (!_view.maximize || _view.barista || _view.shown) {
    return false;
  }
  return (
    _devices.scale ||
    _devices.temperature ||
    !!_devices.machine ||
    (_devices.pressure && _devices.espresso)
  );
}

/**
 * The weight first, without a scale the next value there is. Below it flow,
 * pressure and temperature, and the coffee extraction time once the first
 * drip is taken.
 */
export function liveMeasureRow(
  _devices: LiveDevices,
  _dripTaken: boolean,
): LiveMeasureRow {
  const has = delivered(_devices);
  const values: LiveValue[] = (
    ['weight', 'flow', 'pressure', 'temperature'] as const
  ).filter((_value) => has[_value]);
  if (_dripTaken && has.weight) {
    values.push('dripTime');
  }
  const [main = null, ...side] = values;
  return { main, side: side.slice(0, 4) };
}

/**
 * Who delivers weight, pressure and temperature. Where a sensor and the
 * machine both deliver a value, both write it, so both are named.
 */
export function liveSources(
  _devices: LiveDevices,
  _names: LiveDeviceNames,
): LiveSource[] {
  const has = delivered(_devices);
  const machine = machineDelivers(_devices.machine);
  const from = (
    _own: boolean,
    _ownName: string | undefined,
    _byMachine: boolean,
  ): string[] =>
    [
      _own ? _ownName : undefined,
      _byMachine ? _names.machine : undefined,
    ].filter((_name): _name is string => !!_name);
  const sources: LiveSource[] = [
    {
      value: 'weight',
      names: from(_devices.scale, _names.scale, machine.weight),
    },
    {
      value: 'pressure',
      names: has.pressure
        ? from(_devices.pressure, _names.pressure, machine.pressure)
        : [],
    },
    {
      value: 'temperature',
      names: from(
        _devices.temperature,
        _names.temperature,
        machine.temperature,
      ),
    },
  ];
  return sources.filter((_source) => _source.names.length > 0);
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
  _devices: LiveDevices,
  _phase: BrewBarPhase,
  _liveOpen: boolean,
): boolean {
  return (
    _phase === 'running' &&
    !_liveOpen &&
    liveMeasureRow(_devices, false).main !== null
  );
}
