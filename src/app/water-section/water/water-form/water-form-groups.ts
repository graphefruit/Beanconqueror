import {
  WATER_HARDNESS,
  WATER_MINERALS,
  WaterField,
} from '../../../../stores/waters/water-card-rules';
import { UnitField } from '../../../../stores/waters/water-form-rules';

/**
 * A value of the form: its name with the short name of hardness,
 * alkalinity and dissolved solids below it, the field and its unit as shown;
 * the field is named with the unit in words. The alkalinity tells where it
 * stands against the SCA recommendation.
 */
export interface AmountRow {
  readonly field: WaterField;
  readonly id: string;
  readonly label: string;
  readonly short: string;
  /** The unit as shown; nothing while it is unknown. */
  readonly unit: string;
  /**
   * The name of the field, "Calcium, milligrams per litre", in an element
   * of its own: Ionic takes the names of a field once, so they point to
   * elements whose text follows the unit.
   */
  readonly nameId: string;
  readonly said: string;
  /** Where the alkalinity tells of the SCA recommendation; the others none. */
  readonly hintId: string | null;
  /** The text with its range "(40–75 ppm)" apart, which never breaks. */
  readonly hint:
    | { readonly text: string; readonly range: string; readonly said: string }
    | undefined;
}

/** "KH above … (40–75 ppm)" as the text and the range at its end. */
export function apartRange(text: string): {
  readonly text: string;
  readonly range: string;
} {
  const match = /^(.*\S)\s+(\([^()]*\))$/su.exec(text);
  return match ? { text: match[1], range: match[2] } : { text, range: '' };
}

/**
 * A group of values: hardness and alkalinity, whose unit one row
 * chooses, listed with the dissolved solids, which are always ppm; or the
 * minerals, which stay in their unit, mg/l, named in the heading.
 */
export interface UnitGroup {
  readonly key: 'hardness' | 'minerals';
  /** The heading as shown and as said: "Minerals · mg/L". */
  readonly title: { readonly shown: string; readonly said: string };
  /** Whether a row chooses the unit of the group. */
  readonly unitChoice: boolean;
  readonly fields: readonly UnitField[];
  readonly unitTitle: string;
  readonly unitId: string;
  /** The unit all share as shown, or that they differ. */
  readonly unit: string;
  /** "Unit of the hardness, ppm as calcium carbonate". */
  readonly unitSaid: string;
  readonly rows: readonly AmountRow[];
}

/** The groups of the form and the values each lists. */
export const GROUPS = [
  {
    key: 'hardness',
    title: 'WATER_FORM_HARDNESS',
    unitTitle: 'WATER_FORM_UNIT_HARDNESS',
    rows: WATER_HARDNESS,
    fields: ['general_hardness', 'total_alkalinity'],
  },
  {
    key: 'minerals',
    title: 'WATER_MINERALS',
    // In mg/l: no unit to choose.
    unitTitle: '',
    rows: WATER_MINERALS,
    fields: WATER_MINERALS as readonly UnitField[],
  },
] as const;

/** The short names shown below the name of a value. */
export const SHORT: Partial<Record<WaterField, string>> = {
  general_hardness: 'WATER_GH_SHORT',
  total_alkalinity: 'WATER_KH_SHORT',
  tds: 'WATER_TDS_SHORT',
};
