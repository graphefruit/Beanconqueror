import { parseAmount, WaterAmount } from './water-card-rules';
import { WaterDraft } from './water-form-rules';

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

/**
 * The general hardness the form can take from calcium and magnesium (V4 K3):
 * in the unit of the hardness field, rounded as it is shown. Undefined when
 * calcium or magnesium is missing or not in mg/l, when the hardness has no
 * unit of hardness, or when the field holds that value already.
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
): number | undefined {
  const unit = PER_MMOL[draft.general_hardness_type];
  const calcium = parseAmount(draft.calcium);
  const magnesium = parseAmount(draft.magnesium);
  if (
    !unit ||
    draft.calcium_type !== 'MG_L' ||
    draft.magnesium_type !== 'MG_L' ||
    calcium === 0 ||
    magnesium === 0
  ) {
    return undefined;
  }
  const scale = 10 ** unit.digits;
  const value =
    Math.round(hardnessMmol(calcium, magnesium) * unit.factor * scale) / scale;
  return value === parseAmount(draft.general_hardness) ? undefined : value;
}

/** The recommendation of the SCA for alkalinity, in ppm as CaCO₃. */
const SCA_KH = { low: 40, high: 75 };

/**
 * Where the alkalinity `kh` is against the SCA recommendation of 40 to 75
 * ppm as CaCO₃ (V4 K3), compared in ppm whatever its unit; undefined inside
 * it, or without a value or a unit of hardness.
 */
export function khAgainstSca(
  kh: WaterAmount | undefined,
): 'above' | 'below' | undefined {
  const unit = kh?.unit ? PER_MMOL[kh.unit] : undefined;
  if (!kh || !unit) {
    return undefined;
  }
  const ppm = (kh.value / unit.factor) * PER_MMOL.PPM.factor;
  return ppm > SCA_KH.high ? 'above' : ppm < SCA_KH.low ? 'below' : undefined;
}
