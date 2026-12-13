import { WATER_UNIT } from '../../enums/water/waterUnit';
import { IWater } from '../../interfaces/water/iWater';
import { DeepReadonly } from '../core/read-only';

/** What the card, the detail and the form show of a water, as pure functions. */

export type WaterField =
  | 'general_hardness'
  | 'total_alkalinity'
  | 'tds'
  | 'calcium'
  | 'magnesium'
  | 'sodium'
  | 'potassium'
  | 'chloride'
  | 'sulfate';

/** Hardness, alkalinity and dissolved solids, in the order of the concept (V4 K3). */
export const WATER_HARDNESS: readonly WaterField[] = [
  'general_hardness',
  'total_alkalinity',
  'tds',
];

export const WATER_MINERALS: readonly WaterField[] = [
  'calcium',
  'magnesium',
  'sodium',
  'potassium',
  'chloride',
  'sulfate',
];

/** The name of each value as the app has always called it. */
export const WATER_FIELD_LABELS: Readonly<Record<WaterField, string>> = {
  general_hardness: 'WATER_SECTION.WATER.GENERAL_HARDNESS',
  total_alkalinity: 'WATER_SECTION.WATER.TOTAL_ALKALINITY',
  tds: 'WATER_SECTION.WATER.TDS',
  calcium: 'WATER_SECTION.WATER.CALCIUM',
  magnesium: 'WATER_SECTION.WATER.MAGNESIUM',
  sodium: 'WATER_SECTION.WATER.SODIUM',
  potassium: 'WATER_SECTION.WATER.POTASSIUM',
  chloride: 'WATER_SECTION.WATER.CHLORIDE',
  sulfate: 'WATER_SECTION.WATER.SULFATE',
};

/** The units a value with a unit of its own can have, as stored. */
export const WATER_UNIT_KEYS = Object.keys(WATER_UNIT).filter(
  (key) => key !== 'UNKNOWN',
);

/** A value that was entered, with the key of its unit. */
export interface WaterAmount {
  readonly value: number;
  /** A key of `WATER_UNIT`, or `TDS` for the ppm of dissolved solids. */
  readonly unit: string | undefined;
}

type WaterValues = Pick<
  DeepReadonly<IWater>,
  WaterField | `${Exclude<WaterField, 'tds'>}_type`
>;

/**
 * The key of the unit of `field`; undefined when it is unknown or damaged.
 * Dissolved solids are always ppm.
 */
export function waterUnitKey(
  water: WaterValues,
  field: WaterField,
): string | undefined {
  if (field === 'tds') {
    return 'TDS';
  }
  const unit = water[`${field}_type`] as unknown;
  return typeof unit === 'string' && WATER_UNIT_KEYS.includes(unit)
    ? unit
    : undefined;
}

/**
 * A typed value as a number: a decimal comma counts as a point; anything
 * that is no number, or below 0, is no value (0), as for a new water.
 */
export function parseAmount(text: string): number {
  const value = parseFloat(text.trim().replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * The value of `field` when one was entered: a number above 0, as a new
 * water has 0 everywhere. Older versions stored some values as typed, as
 * text ("120", "12,5"), which count as their number.
 */
export function waterAmount(
  water: WaterValues,
  field: WaterField,
): WaterAmount | undefined {
  const raw = water[field] as unknown;
  const value =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string'
        ? parseAmount(raw)
        : 0;
  return Number.isFinite(value) && value > 0
    ? { value, unit: waterUnitKey(water, field) }
    : undefined;
}

/** How the parts of a line are worded. */
export interface WaterWords {
  readonly gh: string;
  readonly kh: string;
  /** "150 ppm", or "150" without a unit. */
  readonly amount: (value: number, unit: string | undefined) => string;
  /** The short name of a unit: "ppm". */
  readonly unit: (unit: string) => string;
  readonly brews: (count: number) => string;
  /**
   * A unit shared by hardness and alkalinity is named once, at the end; as
   * shown, not as said, where "150" alone would be no amount.
   */
  readonly shareUnit: boolean;
}

/** Values that share a unit named once, at the end: "GH 150", "KH 125 ppm". */
export type WaterPart =
  string | { readonly pieces: readonly string[]; readonly unit: string };

/** A part as one text: the values of a shared unit joined by "·". */
export function waterPartText(part: WaterPart): string {
  return typeof part === 'string' ? part : part.pieces.join('\u00a0· ');
}

/**
 * The line below the name of a water card (V5 3.2): "GH 150 · KH 125 ppm ·
 * 13 brews", each part only when known. Hardness and alkalinity in the same
 * unit name it once, at the end, in one part that wraps after "·" only; at
 * large text each takes a line of its own with the unit (`unit`), so "GH
 * 150" never stands on a line without it. In different units each its own.
 */
export function waterSubline(
  water: WaterValues,
  brews: number,
  words: WaterWords,
): WaterPart[] {
  const gh = waterAmount(water, 'general_hardness');
  const kh = waterAmount(water, 'total_alkalinity');
  const shared = words.shareUnit && !!gh && !!kh && gh.unit === kh.unit;
  const ghText = gh
    ? `${words.gh}\u00a0${words.amount(gh.value, shared ? undefined : gh.unit)}`
    : '';
  const khText = kh
    ? `${words.kh}\u00a0${words.amount(kh.value, kh.unit)}`
    : '';
  const unit = shared && kh.unit ? words.unit(kh.unit) : '';
  return [
    ...(shared ? [{ pieces: [ghText, khText], unit }] : [ghText, khText]),
    brews > 0 ? words.brews(brews) : '',
  ].filter((part) => part !== '');
}

/**
 * The values an opened card shows below its actions (V5 T1 point 4): the
 * dissolved solids, calcium and magnesium that were entered.
 */
export function waterCardValues(
  water: WaterValues,
): { readonly field: WaterField; readonly amount: WaterAmount }[] {
  return (['tds', 'calcium', 'magnesium'] as const).flatMap((field) => {
    const amount = waterAmount(water, field);
    return amount ? [{ field, amount }] : [];
  });
}
