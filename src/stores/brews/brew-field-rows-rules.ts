import { ICardView } from '../../interfaces/parameter/iCardView';
import { CardGroup, cardGroups } from '../core/card-level-rules';
import { nameMatches } from '../core/name-match';
import { DeepReadonly } from '../core/read-only';
import { brewCardParams, brewCardSource } from './brew-card-rules';
import {
  BrewOrderField,
  readBrewFieldOrder,
  StoredBrewOrder,
} from './brew-field-order-rules';
import { boxLabel } from './brew-field-rules';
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

/** All fields in the order of the brew form, with the names they have in it. */
export function brewOrderEntries(order: StoredBrewOrder): BrewOrderEntry[] {
  return readBrewFieldOrder(order).map((key) => ({
    key,
    label: boxLabel(key),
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
  /** In the form whatever is stored. */
  readonly always: boolean;
  /** Never in the form of this method. */
  readonly formLocked: boolean;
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
        always: fixed === true,
        formLocked: fixed === 'espresso' && espresso,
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
  readonly card_view?: DeepReadonly<ICardView>;
  readonly brew_order: StoredBrewOrder;
}

/** Whether a brew takes a field over. */
export interface BrewFieldChoice {
  readonly on: boolean;
  /** Chosen elsewhere, in the template: only to be read here. */
  readonly fixed: boolean;
}

/** A field as the page of the fields of a method shows it. */
export interface BrewFieldRow {
  readonly key: BrewOrderField;
  readonly label: string;
  readonly alias?: string;
  readonly hints: readonly string[];
  readonly inForm: boolean;
  /** Always in the form: no switch, "always". */
  readonly always: boolean;
  /** Never in the form, as an espresso has no water amount of its own. */
  readonly formLocked: boolean;
  /** Switched on, and yet only an espresso has it while a method has no own fields. */
  readonly espressoOnly: boolean;
  /**
   * Whether a new and a repeated brew take it over, also while it is out of the form, as
   * the choice is kept; undefined for what is never taken over, or that the form of this
   * method leaves out although it is switched on.
   */
  readonly fresh?: BrewFieldChoice;
  readonly repeated?: BrewFieldChoice;
  /** The view that the card shows it from; undefined for what is no value of the card. */
  readonly cardLevel?: CardGroup;
  /** The note has a line of its own on the open card, with no place in a view. */
  readonly cardNote?: boolean;
}

/**
 * All fields in the order of the brew form, each with what is set for it. A field that is
 * not listed (`brewFieldListed`) is left out. `ownFields` is false for the template and for a
 * method that follows it. What is stored for a field out of the form stays for when it is on
 * again. `takes` says whose choice decides what a brew takes over: the template can do so for
 * a method whose own switch is off.
 */
export function brewFieldRows(
  sets: BrewFieldListSets,
  espresso: boolean,
  takes: Pick<TakeOver, 'inForm' | 'chosen' | 'fixed'>,
  ownFields = true,
): BrewFieldRow[] {
  const levels = cardGroups(brewCardSource(sets, espresso));
  const onCard = brewCardParams(espresso);
  return brewParameterRows(sets.brew_order, FIELD_LIST_ROWS, espresso)
    .filter(({ key }) => brewFieldListed(sets, key))
    .map(({ key, label, alias, always, formLocked }) => {
      const inForm = always || brewFieldInForm(sets, key, espresso);
      const isLeftOut = inForm && !takes.inForm.includes(key);
      const taken = (entry: 'fresh' | 'repeated') =>
        PRESET_ROWS[key] && !isLeftOut
          ? { on: takes.chosen[entry].has(key), fixed: takes.fixed[entry] }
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
        always,
        formLocked,
        espressoOnly:
          key === 'coffee_first_drip_time' && !espresso && !ownFields,
        fresh: taken('fresh'),
        repeated: taken('repeated'),
        cardLevel: levels.get(onCard.find((param) => param === key)),
        cardNote:
          key === 'note'
            ? switchedOn(sets.visible_list_view_parameters, key)
            : undefined,
      };
    });
}
