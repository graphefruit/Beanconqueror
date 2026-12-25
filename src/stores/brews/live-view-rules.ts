/**
 * The live view of a brew when "Start" opens it as a full screen,
 * which values its measure row shows and which device delivers each of them.
 * And the number plate (LivePlate) that takes the place of that row, in the live view
 * and in the barista mode alike, with the target (BrewTarget) that its bar leads to.
 */

import type {
  BrewReading,
  BrewState,
  WeightStop,
} from '../../brew-session/brew-session';
import { readingsOf } from '../../brew-session/rules/machine-capabilities';
import {
  somethingDelivers,
  suppliersInReach,
  type BrewKind,
  type MeasureSources,
  type SourceDevice,
  type Suppliers,
} from '../../brew-session/rules/measure-sources';
import type { BrewBarPhase } from '../../interfaces/brew/brew-bar';
import { clockText } from '../core/clock-text';
import { NO_VALUE, numberText, type Digits } from '../core/number-text';
import { ratioShown } from '../core/ratio-text';
import { roundedNumber } from '../core/rounded-number';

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

/** The weight that a brew is on its way to. */
export interface BrewTarget {
  readonly grams: number;
  /** Who ends the brew there. Its water is only what somebody wants to pour. */
  readonly by: WeightStop['by'] | 'water';
}

/** What a target follows from besides the devices. */
export interface BrewTargetFacts {
  /** Where the app ends the brew, see BrewSession. */
  readonly stopsAt: WeightStop | null;
  /** The grams that somebody has entered, 0 for none. */
  readonly water: number;
}

/**
 * The target of a brew, null without one and where nothing weighs the brew, as nothing
 * would fill the bar. A pour over that no machine ends is on its way to its water alone:
 * the webhook is called there as well, but by default at the weight of a cup. The water of
 * an espresso is left over from a brew before.
 */
export function brewTarget(
  { weight, kind }: Pick<MeasureSources, 'weight' | 'kind'>,
  { stopsAt, water }: BrewTargetFacts,
): BrewTarget | null {
  if (weight === null) {
    return null;
  }
  if (kind.espresso || stopsAt?.by === 'machine') {
    return stopsAt;
  }
  return water > 0 ? { grams: water, by: 'water' } : null;
}

/** A number of the plate; what a device sends is named as in a BrewReading. */
export type LivePlateValue =
  | 'weight'
  | 'flow'
  | 'averageFlow'
  | 'secondWeight'
  | 'secondFlow'
  | 'pressure'
  | 'temperature'
  | 'ratio'
  /** The coffee extraction time. */
  | 'dripTime';

/** What stands below the weight. */
export type LiveBar =
  /** A bar that fills on the way to the target. */
  | 'fills'
  /** The brew waits: a part runs through the bar. */
  | 'runs'
  /** Nobody sends the weight any more: that is said in the place of the bar. */
  | 'lost'
  /** There is no target. */
  | 'none';

/** Which numbers the plate shows, and where. */
export interface LivePlate {
  /** The number that leads. */
  readonly main: 'weight' | 'time';
  /** The other large one. */
  readonly beside: 'time' | 'pressure' | null;
  readonly bar: LiveBar;
  /** The smaller values, in the order in which they are read. */
  readonly cells: readonly LivePlateValue[];
  /** What the sheet "View" shows, as it finds no room here or is no help in the shot. */
  readonly more: readonly LivePlateValue[];
}

/** What the plate follows from besides the devices. */
export interface LivePlateFacts {
  readonly phase: BrewState['phase'];
  readonly target: BrewTarget | null;
  /** Grams, 0 as long as nobody has entered one; undefined for a brew without a dose. */
  readonly dose: number | undefined;
  /** Seconds into the brew. */
  readonly firstDrip: number | undefined;
  /** How many of the smaller values find room, four where nobody says so. */
  readonly room?: number;
}

const USUAL_ROOM = 4;

const CELLS = [
  'flow',
  'pressure',
  'temperature',
  'secondWeight',
  'secondFlow',
  'ratio',
] as const satisfies readonly LivePlateValue[];
type Cell = (typeof CELLS)[number];

/**
 * Which keep their place where there is room for fewer. The bar says almost the same as
 * the ratio.
 */
const CELLS_BY_RANK: readonly Cell[] = [
  'pressure',
  'flow',
  'secondWeight',
  'temperature',
  'secondFlow',
  'ratio',
];

/** The barista mode shows these alone, as its chart does weight and pressure. */
const BARISTA_CELLS: readonly Cell[] = ['flow', 'pressure'];

/**
 * Who fills the lines of a live chart. In its brew a device keeps its place while it is
 * away, as its values go on once it is back. At any other time only one in reach counts.
 */
export function chartSuppliers(
  phase: BrewState['phase'],
  sources: MeasureSources,
): Suppliers {
  return phase === 'waiting' || phase === 'running'
    ? sources
    : suppliersInReach(sources);
}

/**
 * Who delivers the values of a live view; without anybody it is only a clock, see
 * somethingDelivers(). What a machine tells only as its shot begins has a line in the
 * chart, as it is recorded with each reading, but it is no value of the shot.
 */
export function liveSuppliers(
  phase: BrewState['phase'],
  sources: MeasureSources,
): Suppliers {
  const now = chartSuppliers(phase, sources);
  return now.temperature === 'machine' &&
    !readingsOf(sources.machine).includes('temperature')
    ? { ...now, temperature: null }
    : now;
}

/**
 * The weight leads, and without one the time with the pressure beside it. Each value
 * that somebody delivers has its place, also while it is a dash, so nothing moves in the
 * shot.
 */
export function livePlate(
  sources: MeasureSources,
  facts: LivePlateFacts,
): LivePlate {
  const { phase, dose, room = USUAL_ROOM } = facts;
  const from = liveSuppliers(phase, sources);
  const isWeighed = from.weight !== null;
  const has: Readonly<Record<Cell, boolean>> = {
    flow: isWeighed,
    pressure: isWeighed && from.pressure !== null,
    temperature: from.temperature !== null,
    secondWeight: from.secondWeight !== null,
    secondFlow: from.secondWeight !== null,
    ratio: isWeighed && dose !== undefined,
  };
  const cells = (sources.kind.barista ? BARISTA_CELLS : CELLS).filter(
    (cell) => has[cell],
  );
  const kept = CELLS_BY_RANK.filter((cell) => cells.includes(cell)).slice(
    0,
    room,
  );
  const large: Pick<LivePlate, 'main' | 'beside'> = isWeighed
    ? { main: 'weight', beside: 'time' }
    : { main: 'time', beside: from.pressure === null ? null : 'pressure' };
  return {
    ...large,
    bar: barOf(from.weight, sources.away, facts),
    cells: cells.filter((cell) => kept.includes(cell)),
    more: [
      ...cells.filter((cell) => !kept.includes(cell)),
      ...onlyInSheet(isWeighed, facts),
    ],
  };
}

function barOf(
  weight: Suppliers['weight'],
  away: readonly SourceDevice[],
  { phase, target }: LivePlateFacts,
): LiveBar {
  if (weight === null) {
    return 'none';
  }
  if (away.includes(weight)) {
    return 'lost';
  }
  if (phase === 'waiting') {
    return 'runs';
  }
  return target ? 'fills' : 'none';
}

/**
 * What says something of the shot, but is no help in it. Before it the brew can still
 * have the first drip of the last one.
 */
function onlyInSheet(
  isWeighed: boolean,
  { phase, firstDrip }: LivePlateFacts,
): LivePlateValue[] {
  if (phase !== 'running') {
    return [];
  }
  return [
    ...(isWeighed ? (['averageFlow'] as const) : []),
    ...(firstDrip > 0 ? (['dripTime'] as const) : []),
  ];
}

/** The key of the name of a value, and its unit. */
export interface LiveValueName {
  readonly label: string;
  readonly unit: string;
}

const VALUE_NAMES: Readonly<Record<LivePlateValue, LiveValueName>> = {
  weight: { label: 'BREW_FLOW_WEIGHT', unit: 'g' },
  flow: { label: 'LIVE.FLOW', unit: 'g/s' },
  averageFlow: { label: 'BREW_DETAIL_FLOW_AVERAGE', unit: 'g/s' },
  secondWeight: { label: 'LIVE.COFFEE', unit: 'g' },
  secondFlow: { label: 'LIVE.COFFEE_FLOW', unit: 'g/s' },
  pressure: { label: 'BREW_PRESSURE_FLOW', unit: 'bar' },
  temperature: { label: 'BREW_TEMPERATURE_REALTIME', unit: '°C' },
  ratio: { label: 'BREW_CARD_RATIO', unit: '' },
  dripTime: { label: 'BREW_DATA_CALCULATED_COFFEE_BREW_TIME', unit: '' },
};

const WATER: LiveValueName = { label: 'LIVE.WATER', unit: 'g' };

/** Of two weights the first is the water that was poured, the second the coffee. */
export function liveValueName(
  value: LivePlateValue,
  { secondWeight }: Pick<Suppliers, 'secondWeight'>,
): LiveValueName {
  return value === 'weight' && secondWeight !== null
    ? WATER
    : VALUE_NAMES[value];
}

/** What the text of a value follows from besides the reading. */
export interface LiveValueFacts {
  readonly language: string;
  /** Both as in LivePlateFacts. */
  readonly dose?: number;
  readonly firstDrip?: number;
  readonly weightIgnored?: boolean;
}

const WHOLE: Digits = { max: 0, grouping: false };
const ONE_DECIMAL: Digits = { max: 1, min: 1, grouping: false };
const TWO_DECIMALS: Digits = { max: 2, min: 2, grouping: false };

/**
 * A value as it stands on the plate, a dash while nobody sends it. It keeps its
 * decimals, so that nothing beside it moves. The scale shows what lies on it; the ratio
 * is that of what the brew has taken, as is the weight while the user ignores the scale.
 */
export function liveValueText(
  value: LivePlateValue,
  reading: BrewReading,
  { language, dose, firstDrip, weightIgnored }: LiveValueFacts,
): string {
  switch (value) {
    case 'weight':
      return gramsText(
        weightIgnored ? taken(reading) : reading.weight,
        language,
      );
    case 'secondWeight':
      return gramsText(reading.secondWeight, language);
    case 'flow':
      return digitsText(flowOf(reading.flow, reading.weight), language);
    case 'secondFlow':
      return digitsText(
        flowOf(reading.secondFlow, reading.secondWeight),
        language,
      );
    case 'averageFlow':
      return digitsText(reading.averageFlow, language, TWO_DECIMALS);
    case 'ratio':
      return (
        ratioShown(dose, taken(reading), language, ONE_DECIMAL) ?? NO_VALUE
      );
    case 'dripTime':
      return dripTimeText(liveDripSeconds(reading.seconds, firstDrip));
    default:
      return digitsText(reading[value], language);
  }
}

/** How much of its way the brew has gone, 0 to 1. */
export function liveBarShare(
  { grams }: BrewTarget,
  reading: BrewReading,
): number {
  return Math.min(1, Math.max(0, (taken(reading) ?? 0) / grams));
}

/**
 * The "36" of "of 36 g"; the barista mode sets its targets in tenths and shows them so.
 */
export function liveTargetText(
  { grams }: BrewTarget,
  { barista }: Pick<BrewKind, 'barista'>,
  language: string,
): string {
  return numberText(
    grams,
    language,
    barista ? ONE_DECIMAL : { max: 1, grouping: false },
  );
}

/** The target as a ratio, "1 : 2"; undefined without one or without a dose. */
export function liveTargetRatio(
  target: BrewTarget | null,
  dose: number | undefined,
  language: string,
): string | undefined {
  return ratioShown(dose, target?.grams, language, { max: 1 });
}

/**
 * What the brew has of the weight. `counted` is the last weight that it has taken: it
 * stays while the scale is ignored and while a reading is refused, as that of a lifted
 * cup, and there is none before the start. Of a scale that is gone it says nothing now.
 */
function taken({ weight, counted }: BrewReading): number | undefined {
  return weight === undefined ? undefined : counted;
}

/** It takes several weights to work a flow out. Until then nothing flows. */
function flowOf(
  flow: number | undefined,
  weight: number | undefined,
): number | undefined {
  return flow ?? (weight === undefined ? undefined : 0);
}

/**
 * A weight of the scale with its decimal; from a kilogram on without it, or the large
 * digits would have to shrink.
 */
export function gramsText(grams: number | undefined, language: string): string {
  return digitsText(
    grams,
    language,
    Math.abs(grams) < 999.95 ? ONE_DECIMAL : WHOLE,
  );
}

function digitsText(
  value: number | undefined,
  language: string,
  digits = ONE_DECIMAL,
): string {
  if (!Number.isFinite(value)) {
    return NO_VALUE;
  }
  // A scale at rest sways around 0, and "-0.0" is no weight.
  return numberText(roundedNumber(value, digits.max) || 0, language, digits);
}

function dripTimeText(seconds: number | undefined): string {
  return seconds === undefined ? NO_VALUE : clockText(seconds, { hours: true });
}
