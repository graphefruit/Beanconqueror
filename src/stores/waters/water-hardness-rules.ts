import { WATER_TYPES } from '../../enums/water/waterTypes';
import { parseAmount, WaterAmount } from './water-card-rules';
import { WaterDraft } from './water-form-rules';
import { WATER_PRESETS } from './water-presets';

/**
 * Total hardness in mmol/l from calcium and magnesium in mg/l, the formula of
 * the water hardness calculator.
 */
export function hardnessMmol(calcium: number, magnesium: number): number {
  return 0.02495 * calcium + 0.04114 * magnesium;
}

/** A unit of hardness per mmol/l, and the decimals it is shown with. */
const PER_MMOL: Readonly<
  Record<string, { readonly factor: number; readonly digits: number }>
> = {
  PPM: { factor: 100.09, digits: 0 },
  DH: { factor: 5.608, digits: 1 },
  MMOL_L: { factor: 1, digits: 2 },
};

/** The unit under its key, mg/l of calcium carbonate as ppm; undefined for "Unknown". */
function perMmol(unit: string) {
  return PER_MMOL[unit === 'MG_L' ? 'PPM' : unit];
}

/** `mmol` in `unit`, rounded as shown. */
function rounded(
  mmol: number,
  unit: { readonly factor: number; readonly digits: number },
): number {
  const scale = 10 ** unit.digits;
  return Math.round(mmol * unit.factor * scale) / scale;
}

/**
 * The hardness `value` in the unit `to` instead of `from`, rounded as shown;
 * as it is where one of them is unknown or both are the same. What would
 * round to nothing keeps its first digit, so no value gets lost.
 */
export function convertHardness(
  value: number,
  from: string,
  to: string,
): number {
  const [given, wanted] = [perMmol(from), perMmol(to)];
  if (!given || !wanted || given === wanted || !(value > 0)) {
    return value;
  }
  const mmol = value / given.factor;
  return rounded(mmol, wanted) || Number((mmol * wanted.factor).toPrecision(1));
}

/**
 * The general hardness the form can take from calcium and magnesium:
 * in the unit of the hardness field, rounded as it is shown; mg/l of calcium
 * carbonate are ppm, and a hardness without a unit is given in mg/l.
 * Undefined when calcium or magnesium is missing or not in mg/l, when the
 * field holds that value already, or for a profile of a maker, whose given
 * hardness holds (Third Wave Water gives 220 mg/l, the formula 503).
 */
export function hardnessFromIons(
  draft: Pick<
    WaterDraft,
    | 'calcium'
    | 'calcium_type'
    | 'magnesium'
    | 'magnesium_type'
    | 'general_hardness'
    | 'general_hardness_type'
  >,
  language: string,
  type?: WATER_TYPES,
): { value: number; unit: string } | undefined {
  const typed = draft.general_hardness_type;
  const unit = ['UNKNOWN', ''].includes(typed) ? 'MG_L' : typed;
  const per = perMmol(unit);
  const calcium = parseAmount(draft.calcium, language);
  const magnesium = parseAmount(draft.magnesium, language);
  if (
    !per ||
    WATER_PRESETS.some((preset) => preset.type === type) ||
    draft.calcium_type !== 'MG_L' ||
    draft.magnesium_type !== 'MG_L' ||
    calcium === 0 ||
    magnesium === 0
  ) {
    return undefined;
  }
  const value = rounded(hardnessMmol(calcium, magnesium), per);
  return value === parseAmount(draft.general_hardness, language)
    ? undefined
    : { value, unit };
}

/** The units the calculator gives the hardness in, in its order. */
const CALCULATOR_UNITS = ['DH', 'MMOL_L', 'PPM'] as const;

/**
 * The hardness the calculator gives for calcium and magnesium in mg/l as
 * typed, in °dH, mmol/l and ppm as CaCO₃, rounded as shown. A
 * missing mineral counts as nothing; undefined while neither is entered.
 */
export function calculatedHardness(
  calcium: string,
  magnesium: string,
  language: string,
): readonly WaterAmount[] | undefined {
  const ca = parseAmount(calcium, language);
  const mg = parseAmount(magnesium, language);
  if (ca === 0 && mg === 0) {
    return undefined;
  }
  return CALCULATOR_UNITS.map((unit) => ({
    value: rounded(hardnessMmol(ca, mg), PER_MMOL[unit]),
    unit,
  }));
}

/** The recommendation of the SCA for alkalinity, in ppm as CaCO₃. */
const SCA_KH = { low: 40, high: 75 };

/**
 * The SCA recommendation in `unit`, rounded as shown; undefined for mg/l and
 * without a known unit.
 */
export function scaRange(
  unit: string | undefined,
): { readonly low: number; readonly high: number } | undefined {
  return unit && unit in PER_MMOL
    ? {
        low: convertHardness(SCA_KH.low, 'PPM', unit),
        high: convertHardness(SCA_KH.high, 'PPM', unit),
      }
    : undefined;
}

/**
 * Where the alkalinity `kh` is against the SCA recommendation of 40 to 75
 * ppm as CaCO₃, compared with the limits as shown in its unit; undefined
 * inside it, or without a value (an empty field is 0) or a unit of hardness.
 */
export function khAgainstSca(
  kh: WaterAmount | undefined,
): 'above' | 'below' | undefined {
  const range = scaRange(kh?.unit);
  if (!kh || !range || kh.value <= 0) {
    return undefined;
  }
  return kh.value > range.high
    ? 'above'
    : kh.value < range.low
      ? 'below'
      : undefined;
}
