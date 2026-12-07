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
 * The value of `field` when one was entered: a number above 0, as a new
 * water has 0 everywhere.
 */
export function waterAmount(
  water: WaterValues,
  field: WaterField,
): WaterAmount | undefined {
  const value = water[field] as unknown;
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? { value, unit: waterUnitKey(water, field) }
    : undefined;
}

/** How the parts of a line are worded. */
export interface WaterWords {
  readonly gh: string;
  readonly kh: string;
  /** "150 ppm", or "150" without a unit. */
  readonly amount: (value: number, unit: string | undefined) => string;
  readonly brews: (count: number) => string;
}

/**
 * The line below the name of a water card (V5 3.2): "GH 150 · KH 125 ppm ·
 * 13 brews", each part only when known. Hardness and alkalinity in the same
 * unit name it once, at the end; in different units each its own.
 */
export function waterSubline(
  water: WaterValues,
  brews: number,
  words: WaterWords,
): string[] {
  const gh = waterAmount(water, 'general_hardness');
  const kh = waterAmount(water, 'total_alkalinity');
  const shared = !!gh && !!kh && gh.unit === kh.unit;
  return [
    gh
      ? `${words.gh}\u00a0${words.amount(gh.value, shared ? undefined : gh.unit)}`
      : '',
    kh ? `${words.kh}\u00a0${words.amount(kh.value, kh.unit)}` : '',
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
