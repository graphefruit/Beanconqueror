import {
  WATER_HARDNESS,
  WATER_MINERALS,
  WaterField,
} from '../../../../stores/waters/water-card-rules';
import { UnitField } from '../../../../stores/waters/water-form-rules';

/** A value of the form. */
export interface AmountRow {
  readonly field: WaterField;
  readonly id: string;
  /** Translation key of its name. */
  readonly label: string;
  /** The unit as shown; nothing while it is unknown. */
  readonly unit: string;
  /** The unit in words, which the field is named with; nothing while it is unknown. */
  readonly unitSaid: string;
}

/**
 * A group of values: hardness and alkalinity, whose unit one field
 * chooses, listed with the dissolved solids, which are always ppm; or the
 * minerals, which stay in their unit, mg/l, named in the heading.
 */
export interface UnitGroup {
  readonly key: 'hardness' | 'minerals';
  readonly icon: string;
  /** The heading as shown and as said: "Minerals · mg/L". */
  readonly title: { readonly shown: string; readonly said: string };
  readonly titleId: string;
  /** Whether a field chooses the unit of the group. */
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
    icon: 'beanconqueror-nodo-measuring-cup',
    title: 'WATER_FORM_HARDNESS',
    unitTitle: 'WATER_FORM_UNIT_HARDNESS',
    rows: WATER_HARDNESS,
    fields: ['general_hardness', 'total_alkalinity'],
  },
  {
    key: 'minerals',
    icon: 'beaker-outline',
    title: 'WATER_MINERALS',
    // In mg/l: no unit to choose.
    unitTitle: '',
    rows: WATER_MINERALS,
    fields: WATER_MINERALS as readonly UnitField[],
  },
] as const;
