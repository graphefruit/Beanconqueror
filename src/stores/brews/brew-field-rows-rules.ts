import { OrderBrewParameter } from '../../classes/parameter/orderBrewParameter';
import { CardSwitch, cardSwitch } from '../core/card-field-rules';
import { cardLevelSections } from '../core/card-level-rules';
import { nameMatches } from '../core/name-match';
import { brewCardParams, brewCardSource } from './brew-card-rules';
import {
  BrewOrderField,
  readBrewFieldOrder,
  StoredBrewOrder,
} from './brew-field-order-rules';
import {
  brewFieldInForm,
  brewFieldListed,
  switchedOn,
} from './brew-field-summary-rules';
import { TakeOver } from './brew-takeover-rules';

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

/** How the list of fields shows a field beyond its label. */
interface BrewParameterRowSpec {
  /** Texts below the label; the first one describes the switch. */
  readonly hints?: readonly string[];
  /**
   * Fixed in or out of the form: `true` always in, `'espresso'` out for an
   * espresso, whose brew quantity is not its own.
   */
  readonly fixed?: true | 'espresso';
}

/** The fields a set of switches offers, each with how it is shown. */
type BrewParameterRows = Partial<
  Readonly<Record<BrewOrderField, BrewParameterRowSpec>>
>;

/** A field of `rows`, with its label. */
interface BrewParameterRow {
  readonly key: BrewOrderField;
  readonly label: string;
  /** A second name the field is known by, after a slash. */
  readonly alias?: string;
  readonly disabled: boolean;
}

/**
 * The fields of `rows` in the order of the brew form. `espresso` fixes the
 * fields that are fixed for an espresso.
 */
function brewParameterRows(
  order: StoredBrewOrder,
  rows: BrewParameterRows,
  espresso: boolean,
): BrewParameterRow[] {
  return brewOrderEntries(order)
    .filter(({ key }) => rows[key] !== undefined)
    .map(({ key, label }) => {
      const { fixed } = rows[key];
      return {
        key,
        label,
        alias:
          key === 'brew_temperature_time' ? 'BREW_DATA_SURF_TIME' : undefined,
        disabled: fixed === true || (fixed === 'espresso' && espresso),
      };
    });
}

/**
 * The fields that can be preset and repeated: all but the method, which the
 * form is of and a repeat always keeps, and brew time and photos.
 */
const PRESET_ROWS: BrewParameterRows = {
  bean_type: { hints: ['BREW_PARAMETER_SEVERAL_BEANS_HINT'] },
  bean_weight_in: { hints: ['BEAN_WEIGHT_IN_PLACEHOLDER'] },
  grind_weight: { hints: ['GRIND_WEIGHT_PLACEHOLDER'] },
  mill: {},
  grind_size: {},
  mill_timer: {},
  mill_speed: {},
  mill_feed: { hints: ['BREW_PARAMETER_MILL_FEED_HINT'] },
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
  brew_quantity: { hints: ['BREW_DATA_BREW_QUANTITY_TOOLTIP'] },
  target_weight: {},
  brew_beverage_quantity: {},
  tds: {},
  rating: {},
  note: {},
};

/**
 * The one list of the fields of a method: only bean and method are always
 * there; the grinder is switched like any field, as the presets do.
 */
const FIELD_LIST_ROWS: BrewParameterRows = {
  ...PRESET_ROWS,
  bean_type: { fixed: true },
  method_of_preparation: { fixed: true },
  bean_weight_in: {
    hints: ['BEAN_WEIGHT_IN_PLACEHOLDER', 'BEAN_WEIGHT_IN_PLACEHOLDER_NO_BR'],
  },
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

/** Texts of further words a field is found by, never shown. */
const SEARCH_WORDS: Readonly<Partial<Record<BrewOrderField, string>>> = {
  method_of_preparation_tool: 'FIELDS_SEARCH_WORDS.TOOLS',
  water: 'FIELDS_SEARCH_WORDS.WATER',
  vessel: 'FIELDS_SEARCH_WORDS.VESSEL',
};

/** The rows with a word of their name, or of their further words, that starts with `query`. */
export function brewFieldsMatching<
  R extends { readonly key: BrewOrderField; readonly name: string },
>(rows: readonly R[], query: string, t: (key: string) => string): R[] {
  return rows.filter((row) => {
    const words = SEARCH_WORDS[row.key];
    return (
      nameMatches(row.name, query) ||
      (words !== undefined && nameMatches(t(words), query))
    );
  });
}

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
}

/** A field as the one list of the fields of a method shows it. */
export interface BrewFieldRow {
  readonly key: BrewOrderField;
  readonly label: string;
  readonly alias?: string;
  /** The hints of the field and of its presetting, each once. */
  readonly hints: readonly string[];
  readonly inForm: boolean;
  /** Always in the form: no switch, "always". */
  readonly always: boolean;
  /** The switch "in the form" shows its state but cannot change it. */
  readonly formLocked: boolean;
  /** A new brew takes the value over, whoever has switched that on. */
  readonly prefilled: boolean;
  readonly onCard: boolean;
  /** Repeating a brew takes the value over, by whoever's choice. */
  readonly repeated: boolean;
  /** "Preset": only while presetting from the last brew is on. */
  readonly preset?: BrewFieldSwitch;
  /** "Show on the card": the values the user chooses, at most six in standard. */
  readonly card?: CardSwitch;
  /** Taken over when repeating a brew: only while that is on. */
  readonly repeat?: BrewFieldSwitch;
}

function presetSwitch(
  set: object,
  key: BrewOrderField,
): BrewFieldSwitch | undefined {
  return PRESET_ROWS[key] === undefined
    ? undefined
    : { on: switchedOn(set, key) };
}

/** The note has a line of its own on the card, with no place in a view. */
const OWN_CARD_LINE: readonly BrewOrderField[] = ['note'];

/**
 * How many values standard holds of its own, where a value switched on goes;
 * compact has its own room. A field out of the form keeps its place, as in
 * the editor of the views, so switched on again it never pushes the card
 * over its limit.
 */
export function brewFieldCardCount(
  sets: BrewFieldListSets,
  espresso: boolean,
): number {
  return (
    cardLevelSections(brewCardSource(sets, espresso)).find(
      (section) => section.group === 'standard',
    )?.count ?? 0
  );
}

function cardFieldSwitch(
  sets: BrewFieldListSets,
  key: BrewOrderField,
  espresso: boolean,
  count: number,
): CardSwitch | undefined {
  const on = switchedOn(sets.visible_list_view_parameters, key);
  if (OWN_CARD_LINE.includes(key)) {
    return { on, locked: false };
  }
  return (brewCardParams(espresso) as readonly string[]).includes(key)
    ? cardSwitch(on, count)
    : undefined;
}

/**
 * All fields in the order of the brew form, each with what the sets of
 * switches (form, preset, card, repeat) store for it, as one list. A field that
 * is not listed (`brewFieldListed`) is left out. The `template` repeats with
 * its fields whenever a method has none of its own: it has no switch for it.
 * A field out of the form is not preset, shown or repeated, so it offers none
 * of these switches; what they store stays for when it is on again.
 * `takes` says what a brew really takes over: the template can decide that for
 * a method whose own switch is off.
 */
export function brewFieldRows(
  sets: BrewFieldListSets,
  espresso: boolean,
  takes: Pick<TakeOver, 'fresh' | 'repeated'>,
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
      const card = inForm
        ? cardFieldSwitch(sets, key, espresso, onCard)
        : undefined;
      const repeat =
        inForm && repeating
          ? presetSwitch(sets.repeat_coffee_parameters, key)
          : undefined;
      return {
        key,
        label,
        alias,
        hints: [
          ...new Set(
            [FIELD_LIST_ROWS, PRESET_ROWS].flatMap(
              (rows) => rows[key]?.hints ?? [],
            ),
          ),
        ],
        inForm,
        always: disabled && inForm,
        formLocked: disabled && !inForm,
        prefilled: takes.fresh.includes(key),
        onCard: card?.on ?? false,
        repeated: takes.repeated.includes(key),
        preset:
          inForm && presetting
            ? presetSwitch(sets.default_last_coffee_parameters, key)
            : undefined,
        card,
        repeat,
      };
    });
}
