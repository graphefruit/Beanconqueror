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

/** The hardness of calcium and magnesium (mg/l) in `unit`, rounded as shown. */
function hardnessIn(
  unit: { readonly factor: number; readonly digits: number },
  calcium: number,
  magnesium: number,
): number {
  const scale = 10 ** unit.digits;
  return (
    Math.round(hardnessMmol(calcium, magnesium) * unit.factor * scale) / scale
  );
}

/**
 * The general hardness the form can take from calcium and magnesium (V4 K3):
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
  const per = PER_MMOL[unit === 'MG_L' ? 'PPM' : unit];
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
  const value = hardnessIn(per, calcium, magnesium);
  return value === parseAmount(draft.general_hardness, language)
    ? undefined
    : { value, unit };
}

/** The units the calculator gives the hardness in, in its order (V5 T14). */
const CALCULATOR_UNITS = ['DH', 'MMOL_L', 'PPM'] as const;

/**
 * The hardness the calculator gives for calcium and magnesium in mg/l as
 * typed (V5 T14), in °dH, mmol/l and ppm as CaCO₃, rounded as shown. A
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
    value: hardnessIn(PER_MMOL[unit], ca, mg),
    unit,
  }));
}

/** The recommendation of the SCA for alkalinity, in ppm as CaCO₃. */
const SCA_KH = { low: 40, high: 75 };

/**
 * Where the alkalinity `kh` is against the SCA recommendation of 40 to 75
 * ppm as CaCO₃ (V4 K3), compared in ppm whatever its unit; undefined inside
 * it, or without a value (an empty field is 0) or a unit of hardness.
 */
export function khAgainstSca(
  kh: WaterAmount | undefined,
): 'above' | 'below' | undefined {
  const unit = kh?.unit ? PER_MMOL[kh.unit] : undefined;
  if (!kh || !unit || kh.value <= 0) {
    return undefined;
  }
  const ppm = (kh.value / unit.factor) * PER_MMOL.PPM.factor;
  return ppm > SCA_KH.high ? 'above' : ppm < SCA_KH.low ? 'below' : undefined;
}
