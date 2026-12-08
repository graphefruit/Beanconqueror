import { hardnessMmol } from '../../../stores/waters/water-hardness-rules';

/** What a field holds: text while typing, a number after it lost focus. */
export type MineralContent = number | string | null | undefined;

/**
 * German degree of hardness (°dH) from calcium and magnesium in mg/l, with two
 * decimals. Calcium counts 1.4 instead of the exact 1.402; changing it would
 * change the shown values.
 */
export function germanHardness(
  calcium: MineralContent,
  magnesium: MineralContent,
): string {
  return ((Number(calcium) * 1.4 + Number(magnesium) * 2.307) / 10).toFixed(2);
}

/** Total hardness in mmol/l from calcium and magnesium in mg/l. */
export function totalHardness(
  calcium: MineralContent,
  magnesium: MineralContent,
): string {
  return hardnessMmol(Number(calcium), Number(magnesium)).toFixed(2);
}
