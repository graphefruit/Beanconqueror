import { OrderBrewParameter } from '../../classes/parameter/orderBrewParameter';
import { cardFieldCount, cardSwitch } from '../core/card-field-rules';
import { brewCardParams } from './brew-card-rules';
import {
  BrewOrderField,
  isBrewOrderField,
  readBrewFieldOrder,
  StoredBrewOrder,
} from './brew-field-order-rules';
import {
  brewFieldInForm,
  brewFieldListed,
  brewFieldPrefilled,
  switchedOn,
} from './brew-field-summary-rules';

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

/**
 * The one list of the fields of a method: only bean and method are always
 * there; the grinder is switched like any field, as the presets do.
 */
const FIELD_LIST_ROWS: BrewParameterRows = { ...MANAGE_ROWS, mill: {} };

/** The sets of brew parameters the one list of fields reads. */
export interface BrewFieldListSets {
  readonly manage_parameters: object;
  readonly default_last_coffee_parameters: object;
  readonly visible_list_view_parameters: object;
  readonly repeat_coffee_parameters: object;
  readonly brew_order: StoredBrewOrder;
}

/** A switch of the sheet of a field. */
export interface BrewFieldSwitch {
  readonly on: boolean;
  /** Fixed, or off on a full card: shown, not changed. */
  readonly locked: boolean;
}

/** A field as the one list of the fields of a method shows it. */
export interface BrewFieldRow {
  readonly key: BrewOrderField;
  readonly label: string;
  readonly alias?: string;
  /** The hints the former tabs showed for the field, each once. */
  readonly hints: readonly string[];
  readonly inForm: boolean;
  /** Always in the form: no switch, "always". */
  readonly always: boolean;
  /** The switch "in the form" shows its state but cannot change it. */
  readonly formLocked: boolean;
  /** A new brew takes the value over from the last brew. */
  readonly prefilled: boolean;
  readonly onCard: boolean;
  /** "Preset": only while presetting from the last brew is on. */
  readonly preset?: BrewFieldSwitch;
  /** "Show on the card": the values the user chooses, at most six. */
  readonly card?: BrewFieldSwitch;
  /** Taken over when repeating a brew: only while that is on. */
  readonly repeat?: BrewFieldSwitch;
}

function fieldSwitch(
  rows: BrewParameterRows,
  set: object,
  key: BrewOrderField,
  espresso: boolean,
): BrewFieldSwitch | undefined {
  const spec = rows[key];
  return spec === undefined
    ? undefined
    : {
        on: switchedOn(set, key),
        locked: spec.fixed === true || (spec.fixed === 'espresso' && espresso),
      };
}

/** The note has a line of its own on the card, with no place of the six. */
const OWN_CARD_LINE: readonly BrewOrderField[] = ['note'];

/** How many values are on the card, of those the user chooses. */
export function brewFieldCardCount(
  sets: BrewFieldListSets,
  espresso: boolean,
): number {
  return cardFieldCount(
    sets.visible_list_view_parameters,
    brewCardParams(espresso).filter(
      (key) => !isBrewOrderField(key) || brewFieldListed(sets, key),
    ),
  );
}

function cardFieldSwitch(
  sets: BrewFieldListSets,
  key: BrewOrderField,
  espresso: boolean,
  count: number,
): BrewFieldSwitch | undefined {
  const on = switchedOn(sets.visible_list_view_parameters, key);
  if (OWN_CARD_LINE.includes(key)) {
    return { on, locked: false };
  }
  return (brewCardParams(espresso) as readonly string[]).includes(key)
    ? cardSwitch(on, count)
    : undefined;
}

/**
 * All fields in the order of the brew form, each with what the former tabs
 * (manage, preset, list view, repeat) set for it, as one list. A field that
 * is not listed (`brewFieldListed`) is left out. The `template` repeats with
 * its fields whenever a method has none of its own: it has no switch for it.
 */
export function brewFieldRows(
  sets: BrewFieldListSets,
  espresso: boolean,
  template = false,
): BrewFieldRow[] {
  const presetting = switchedOn(sets.manage_parameters, 'set_last_coffee_brew');
  const repeating =
    template ||
    switchedOn(sets.repeat_coffee_parameters, 'repeat_coffee_active');
  const onCard = brewFieldCardCount(sets, espresso);
  return brewParameterRows(sets.brew_order, FIELD_LIST_ROWS, espresso)
    .filter(({ key }) => brewFieldListed(sets, key))
    .map(({ key, label, alias, disabled }) => {
      const inForm = brewFieldInForm(sets, key, espresso);
      const card = cardFieldSwitch(sets, key, espresso, onCard);
      return {
        key,
        label,
        alias,
        hints: [
          ...new Set(
            [FIELD_LIST_ROWS, DEFAULT_ROWS, LIST_VIEW_ROWS].flatMap(
              (rows) => rows[key]?.hints ?? [],
            ),
          ),
        ],
        inForm,
        always: disabled && inForm,
        formLocked: disabled && !inForm,
        prefilled: inForm && brewFieldPrefilled(sets, key),
        onCard: card?.on ?? false,
        preset: presetting
          ? fieldSwitch(
              DEFAULT_ROWS,
              sets.default_last_coffee_parameters,
              key,
              espresso,
            )
          : undefined,
        card,
        repeat: repeating
          ? fieldSwitch(
              REPEAT_ROWS,
              sets.repeat_coffee_parameters,
              key,
              espresso,
            )
          : undefined,
      };
    });
}

/** The sets the sheet of a field switches. */
export type BrewFieldSheetSection =
  | 'default_last_coffee_parameters'
  | 'visible_list_view_parameters'
  | 'repeat_coffee_parameters';

/** What a switch of the sheet stores, as one change of the sets. */
export type BrewFieldSheetChange = Partial<
  Record<BrewFieldSheetSection | 'manage_parameters', Record<string, boolean>>
>;

/**
 * The change a switch of the sheet of `row` makes: presetting a field that
 * is not in the form puts it in the form as well, as there is nothing to
 * preset otherwise.
 */
export function brewFieldSheetChange(
  row: BrewFieldRow,
  section: BrewFieldSheetSection,
  value: boolean,
): BrewFieldSheetChange {
  const change: BrewFieldSheetChange = { [section]: { [row.key]: value } };
  return section === 'default_last_coffee_parameters' &&
    value &&
    !row.inForm &&
    !row.formLocked
    ? { ...change, manage_parameters: { [row.key]: true } }
    : change;
}
