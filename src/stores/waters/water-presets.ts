import { WATER_TYPES } from '../../enums/water/waterTypes';
import { WATER_UNIT } from '../../enums/water/waterUnit';
import { WATER_UNIT_TDS } from '../../enums/water/waterUnitTds';
import { IWater } from '../../interfaces/water/iWater';
import { WaterField } from './water-card-rules';

type Mineral = Exclude<WaterField, 'tds'>;

/** A water a new one can start from, with the values of its maker in mg/l. */
export interface WaterPreset {
  readonly type: WATER_TYPES;
  /** Third Wave Water, or the further profiles. */
  readonly group: 'tww' | 'more';
  readonly values: Readonly<Partial<Record<Mineral, number>>>;
  readonly tds: number;
  readonly note: string;
}

const TWW = 'https://thirdwavewater.com/';
const EMPIRICAL = 'https://empiricalwater.com/';

function tww(
  type: WATER_TYPES,
  [gh, kh, ca, mg, na, k, tds]: readonly number[],
): WaterPreset {
  return {
    type,
    group: 'tww',
    values: {
      general_hardness: gh,
      total_alkalinity: kh,
      calcium: ca,
      magnesium: mg,
      sodium: na,
      potassium: k,
    },
    tds,
    note: TWW,
  };
}

const T = WATER_TYPES;

/**
 * The profiles of the makers as the app has always filled them in. Values
 * a maker gives no number for keep the unknown unit of a new water.
 */
export const WATER_PRESETS: readonly WaterPreset[] = [
  tww(
    T.THIRD_WAVE_WATER_CLASSIC_LIGHT_ROAST_PROFILE,
    [220, 35, 45, 95, 10, 0, 150],
  ),
  tww(T.THIRD_WAVE_WATER_MEDIUM_ROAST_PROFILE, [210, 85, 45, 90, 0, 15, 150]),
  tww(T.THIRD_WAVE_WATER_DARK_ROAST_PROFILE, [160, 137, 40, 60, 80, 0, 180]),
  tww(
    T.THIRD_WAVE_WATER_ESPRESSO_MACHINE_PROFILE,
    [210, 85, 45, 90, 0, 15, 150],
  ),
  tww(T.THIRD_WAVE_WATER_COLD_BREW_PROFILE, [180, 180, 0, 60, 80, 40, 220]),
  tww(T.THIRD_WAVE_WATER_LOW_ACID_PROFILE, [160, 180, 0, 60, 80, 40, 220]),
  {
    type: T.PURE_COFFEE_WATER,
    group: 'more',
    values: {
      general_hardness: 65,
      total_alkalinity: 45,
      calcium: 0,
      magnesium: 16,
      sodium: 21,
      potassium: 0,
    },
    tds: 110,
    note: 'https://www.purecoffeewater.com/',
  },
  {
    type: T.EMPIRICAL_WATER_SPRING,
    group: 'more',
    values: {
      general_hardness: 65.2,
      total_alkalinity: 64.1,
      calcium: 17.5,
      magnesium: 5.2,
      sodium: 17.8,
      potassium: 2,
      chloride: 15,
      sulfate: 20.7,
    },
    tds: 156.7,
    note: EMPIRICAL,
  },
  {
    type: T.EMPIRICAL_WATER_GLACIAL,
    group: 'more',
    values: {
      general_hardness: 34.6,
      total_alkalinity: 29.4,
      calcium: 9.3,
      magnesium: 2.8,
      sodium: 5.7,
      potassium: 1,
      chloride: 6.9,
      sulfate: 8.8,
    },
    tds: 70.2,
    note: EMPIRICAL,
  },
];

/** The fields a new water takes from `preset`: its values in mg/l, TDS in ppm. */
export function presetFields(preset: WaterPreset): Partial<IWater> {
  const fields: Partial<Record<string, unknown>> = {
    type: preset.type,
    note: preset.note,
    tds: preset.tds,
    tds_type: 'PPM' as WATER_UNIT_TDS,
  };
  for (const [field, value] of Object.entries(preset.values)) {
    fields[field] = value;
    fields[`${field}_type`] = 'MG_L' as WATER_UNIT;
  }
  return fields as Partial<IWater>;
}
