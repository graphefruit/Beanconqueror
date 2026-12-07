import { OrderBrewParameter } from '../../classes/parameter/orderBrewParameter';
import {
  BrewOrderField,
  readBrewFieldOrder,
  StoredBrewOrder,
} from '../../stores/brews/brew-field-order-rules';

export interface BrewOrderEntry {
  readonly key: BrewOrderField;
  readonly label: string;
}

const LABELS = new OrderBrewParameter();

/** All fields in the order of the brew form, with their labels. */
export function brewOrderEntries(order: StoredBrewOrder): BrewOrderEntry[] {
  return readBrewFieldOrder(order).map((key) => ({
    key,
    label: LABELS.getLabel(key),
  }));
}

/** How a tab with switches shows a field beyond its label. */
export interface BrewParameterRowSpec {
  /** Texts below the label; the first one describes the switch. */
  readonly hints?: readonly string[];
  /** Always on: `true`, or only for an espresso, whose brew quantity is fixed. */
  readonly fixed?: true | 'espresso';
}

/** The fields a tab with switches offers, each with how it is shown. */
export type BrewParameterRows = Partial<
  Readonly<Record<BrewOrderField, BrewParameterRowSpec>>
>;

/** A field as a tab with switches shows it. */
export interface BrewParameterRow {
  readonly key: BrewOrderField;
  readonly label: string;
  /** A second name the field is known by, after a slash. */
  readonly alias?: string;
  readonly hints: readonly string[];
  readonly disabled: boolean;
}

/**
 * The fields of `rows` in the order of the brew form. `espresso` fixes the
 * fields that are fixed for an espresso.
 */
export function brewParameterRows(
  order: StoredBrewOrder,
  rows: BrewParameterRows,
  espresso: boolean,
): BrewParameterRow[] {
  return brewOrderEntries(order)
    .filter(({ key }) => rows[key] !== undefined)
    .map(({ key, label }) => {
      const { hints = [], fixed } = rows[key];
      return {
        key,
        label,
        alias:
          key === 'brew_temperature_time' ? 'BREW_DATA_SURF_TIME' : undefined,
        hints,
        disabled: fixed === true || (fixed === 'espresso' && espresso),
      };
    });
}

const BEAN_WEIGHT_IN = { hints: ['BEAN_WEIGHT_IN_PLACEHOLDER'] };
const GRIND_WEIGHT = { hints: ['GRIND_WEIGHT_PLACEHOLDER'] };
const BREW_QUANTITY = { hints: ['BREW_DATA_BREW_QUANTITY_TOOLTIP'] };

/** The fields that can be preset and repeated: all but time and photos. */
const PRESET_ROWS: BrewParameterRows = {
  bean_type: { hints: ['BREW_PARAMETER_SEVERAL_BEANS_HINT'] },
  bean_weight_in: BEAN_WEIGHT_IN,
  grind_weight: GRIND_WEIGHT,
  mill: {},
  grind_size: {},
  mill_timer: {},
  mill_speed: {},
  method_of_preparation: { fixed: true },
  method_of_preparation_tool: { hints: ['PREPARATION_TOOLS_PLACEHOLDER'] },
  brew_temperature: {},
  water: { hints: ['WATER_PLACEHOLDER'] },
  vessel: { hints: ['VESSEL_PLACEHOLDER'] },
  pressure_profile: {},
  brew_temperature_time: {},
  brew_time: {},
  coffee_first_drip_time: {
    hints: ['BREW_DATA_COFFEE_FIRST_DRIP_TIME_TOOLTIP'],
  },
  coffee_blooming_time: {},
  coffee_type: {},
  coffee_concentration: {},
  brew_quantity: { ...BREW_QUANTITY, fixed: 'espresso' },
  brew_beverage_quantity: {},
  tds: {},
  rating: {},
  note: {},
};

/** The fields of the form; bean, grinder and method are always there. */
export const MANAGE_ROWS: BrewParameterRows = {
  ...PRESET_ROWS,
  bean_type: { fixed: true },
  bean_weight_in: {
    hints: ['BEAN_WEIGHT_IN_PLACEHOLDER', 'BEAN_WEIGHT_IN_PLACEHOLDER_NO_BR'],
  },
  mill: { fixed: true },
  brew_quantity: {
    hints: [
      'BREW_DATA_BREW_QUANTITY_TOOLTIP',
      'BREW_DATA_BREW_QUANTITY_TOOLTIP_BREW_RATIO',
    ],
    fixed: 'espresso',
  },
  brew_beverage_quantity: {
    hints: ['BREW_DATA_BREW_BEVERAGE_QUANTITY_TOOLTIP_BREW_RATIO'],
  },
  set_custom_brew_time: {},
  attachments: {},
};

/** Presetting from the last brew and repeating offer the same fields. */
export const DEFAULT_ROWS = PRESET_ROWS;
export const REPEAT_ROWS = PRESET_ROWS;

/** The fields of the brew list; bean, dose, quantities and TDS are always there. */
export const LIST_VIEW_ROWS: BrewParameterRows = {
  ...PRESET_ROWS,
  bean_type: { fixed: true },
  bean_weight_in: BEAN_WEIGHT_IN,
  grind_weight: { ...GRIND_WEIGHT, fixed: true },
  method_of_preparation: {},
  brew_quantity: { ...BREW_QUANTITY, fixed: true },
  brew_beverage_quantity: { fixed: true },
  tds: { fixed: true },
};
