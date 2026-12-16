import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import type { IManageBrewParameter } from '../../interfaces/parameter/iManageBrewParameter';
import {
  brewBlocksPlace,
  BrewOrderField,
  readBrewFieldOrder,
  StoredBrewOrder,
} from '../../stores/brews/brew-field-order-rules';

/**
 * Which fields the brew form and the brew details show, and in which order:
 * one list in the order of `readBrewFieldOrder`, without sections.
 *
 * Screen readers and the Tab key follow the markup, so the views render
 * their fields in this order instead of sorting them on screen with the CSS
 * `order` property. Entries placed with the same parameter keep the order
 * they have in the table. Conditions on the state of a view (the chosen
 * grinder, the loaded brew) stay in its template.
 */

/** A brew parameter with a place in the order of the fields. */
export type BrewParameterKey = BrewOrderField;

/**
 * An entry of the layout: a brew parameter, a block without an order of its
 * own that is placed with one of them, or the blocks of machine and devices.
 */
export type BrewFieldKey =
  | BrewParameterKey
  | 'bean_age'
  | 'brew_ratio'
  | 'graph'
  | 'calculated_coffee_brew_time'
  | 'calculated_extraction_yield'
  | 'blocks';

/** What the layout reads from the settings. */
export interface BrewFieldSettings {
  /** A switch that is not there counts as off. */
  manage_parameters: Readonly<Partial<IManageBrewParameter>>;
  /** Read by `readBrewFieldOrder`. */
  brew_order: StoredBrewOrder;
}

/** What the layout reads from the chosen preparation. */
export interface BrewFieldPreparation extends BrewFieldSettings {
  use_custom_parameters: boolean;
  style_type: PREPARATION_STYLE_TYPE;
}

/** What decides whether an entry is shown. */
interface VisibilityInput {
  /**
   * The parameters that are switched on: those of the preparation when it
   * uses custom parameters, the global ones otherwise.
   */
  parameters: Readonly<Partial<IManageBrewParameter>>;
  customParameters: boolean;
  espresso: boolean;
}

/** Where the blocks stand: see `brewBlocksPlace`. */
const BLOCKS_PLACE = 'blocks';

interface BrewFieldEntry {
  key: BrewFieldKey;
  /** The parameter whose place places the entry, or the place of the blocks. */
  sortedAs: BrewParameterKey | typeof BLOCKS_PLACE;
  /** Whether the entry is shown; an entry without a rule always is. */
  visible?: (_input: VisibilityInput) => boolean;
}

/**
 * The entries a view can show, in the order they had in its markup. That
 * order decides between entries placed with the same parameter.
 */
export type BrewFieldTable = readonly BrewFieldEntry[];

/** The shown entries, in the order to render them. */
export type BrewFieldLayout = readonly BrewFieldKey[];

/** The layout while no settings or preparation are loaded yet. */
export const EMPTY_BREW_FIELD_LAYOUT: BrewFieldLayout = [];

/**
 * The blocks of machine and devices: no field, so they cannot be moved; they
 * stand right before the first measured field.
 */
const BLOCKS: BrewFieldEntry = { key: 'blocks', sortedAs: BLOCKS_PLACE };

/** A parameter that is shown when it is switched on. */
function parameter(_key: BrewParameterKey): BrewFieldEntry {
  return {
    key: _key,
    sortedAs: _key,
    visible: (_input) => _input.parameters[_key],
  };
}

/**
 * The graph of the brew details is placed with the brew time, but stays when
 * the brew time is hidden: it is shown whenever the brew has one.
 */
const GRAPH: BrewFieldEntry = {
  key: 'graph',
  sortedAs: 'brew_time',
};

/** The brew time from the first drip on, placed with the brew time. */
const CALCULATED_COFFEE_BREW_TIME: BrewFieldEntry = {
  key: 'calculated_coffee_brew_time',
  sortedAs: 'brew_time',
  // With custom parameters the first drip time alone shows it, even when
  // the brew time is switched off.
  visible: (_input) =>
    _input.parameters.coffee_first_drip_time &&
    (_input.customParameters ||
      (_input.parameters.brew_time && _input.espresso)),
};

/**
 * The first drip time is an espresso parameter, unless a preparation
 * switches it on in its custom parameters.
 */
const COFFEE_FIRST_DRIP_TIME: BrewFieldEntry = {
  key: 'coffee_first_drip_time',
  sortedAs: 'coffee_first_drip_time',
  visible: (_input) =>
    _input.parameters.coffee_first_drip_time &&
    (_input.espresso || _input.customParameters),
};

/** Espresso has no amount of water; it is brewed by the beverage quantity. */
const BREW_QUANTITY: BrewFieldEntry = {
  key: 'brew_quantity',
  sortedAs: 'brew_quantity',
  visible: (_input) => _input.parameters.brew_quantity && !_input.espresso,
};

/** Computed from ground coffee, beverage quantity and TDS; placed with TDS. */
const CALCULATED_EXTRACTION_YIELD: BrewFieldEntry = {
  key: 'calculated_extraction_yield',
  sortedAs: 'tds',
  visible: (_input) =>
    _input.parameters.grind_weight &&
    _input.parameters.brew_beverage_quantity &&
    _input.parameters.tds,
};

/**
 * The fields of the brew form (add, edit and repeat a brew). The graph runs
 * the brew with the connected devices and is part of the blocks.
 */
export const BREW_FORM_FIELDS: BrewFieldTable = [
  parameter('grind_size'),
  parameter('grind_weight'),
  parameter('brew_temperature'),
  parameter('method_of_preparation'),
  parameter('bean_type'),
  parameter('mill'),
  parameter('mill_speed'),
  parameter('mill_timer'),
  parameter('pressure_profile'),
  parameter('method_of_preparation_tool'),
  parameter('water'),
  parameter('bean_weight_in'),
  parameter('vessel'),
  BLOCKS,
  parameter('brew_temperature_time'),
  parameter('brew_time'),
  CALCULATED_COFFEE_BREW_TIME,
  parameter('coffee_blooming_time'),
  COFFEE_FIRST_DRIP_TIME,
  BREW_QUANTITY,
  parameter('coffee_type'),
  parameter('coffee_concentration'),
  parameter('rating'),
  parameter('note'),
  parameter('brew_beverage_quantity'),
  parameter('tds'),
  CALCULATED_EXTRACTION_YIELD,
  parameter('set_custom_brew_time'),
  parameter('attachments'),
];

/**
 * The fields of the brew details. They always end with the creation date,
 * which has no sort order of its own.
 */
export const BREW_DETAIL_FIELDS: BrewFieldTable = [
  parameter('grind_size'),
  parameter('grind_weight'),
  parameter('brew_temperature'),
  parameter('method_of_preparation'),
  parameter('bean_type'),
  // Placed with the bean, but shown without it as well.
  { key: 'bean_age', sortedAs: 'bean_type' },
  { key: 'brew_ratio', sortedAs: 'bean_type' },
  parameter('mill'),
  parameter('mill_speed'),
  parameter('mill_timer'),
  parameter('pressure_profile'),
  parameter('method_of_preparation_tool'),
  parameter('bean_weight_in'),
  parameter('vessel'),
  parameter('water'),
  BLOCKS,
  parameter('brew_temperature_time'),
  GRAPH,
  parameter('brew_time'),
  CALCULATED_COFFEE_BREW_TIME,
  parameter('coffee_blooming_time'),
  COFFEE_FIRST_DRIP_TIME,
  BREW_QUANTITY,
  parameter('coffee_type'),
  parameter('coffee_concentration'),
  parameter('rating'),
  parameter('brew_beverage_quantity'),
  parameter('tds'),
  CALCULATED_EXTRACTION_YIELD,
  parameter('note'),
  parameter('attachments'),
];

/**
 * The shown entries of `_fields` in the configured order. Like everywhere
 * else in the brew views, a preparation with custom parameters brings its
 * own switches and order; otherwise the global settings apply.
 */
export function brewFieldLayout(
  _fields: BrewFieldTable,
  _settings: BrewFieldSettings,
  _preparation: BrewFieldPreparation,
): BrewFieldLayout {
  const customParameters = !!_preparation.use_custom_parameters;
  const configured = customParameters ? _preparation : _settings;
  const input: VisibilityInput = {
    parameters: configured.manage_parameters,
    customParameters,
    espresso: _preparation.style_type === PREPARATION_STYLE_TYPE.ESPRESSO,
  };
  const order = readBrewFieldOrder(configured.brew_order);
  const place = new Map<string, number>(
    order.map((key, index) => [key, index]),
  );
  const shown = _fields
    .map((entry, position) => ({
      entry,
      position,
      place: place.get(entry.sortedAs),
    }))
    .filter(
      ({ entry }) =>
        entry.sortedAs !== BLOCKS_PLACE &&
        (entry.visible === undefined || entry.visible(input)),
    )
    .sort((a, b) => a.place - b.place || a.position - b.position)
    .map(({ entry }) => entry);
  if (_fields.includes(BLOCKS)) {
    const blocks = brewBlocksPlace(shown.map((entry) => entry.sortedAs));
    shown.splice(blocks, 0, BLOCKS);
  }
  return shown.map((entry) => entry.key);
}

/**
 * The shown fields before and after the blocks. The views render the blocks
 * once between them, so a new layout never creates them anew.
 */
export function aroundBlocks(_layout: BrewFieldLayout): {
  before: readonly BrewFieldKey[];
  after: readonly BrewFieldKey[];
} {
  const blocks = _layout.indexOf('blocks');
  return blocks < 0
    ? { before: _layout, after: [] }
    : { before: _layout.slice(0, blocks), after: _layout.slice(blocks + 1) };
}

/** Values that stand side by side when they follow each other (V5 T6). */
const GRID_FIELDS: ReadonlySet<BrewFieldKey> = new Set<BrewFieldKey>([
  'grind_weight',
  'brew_quantity',
  'brew_temperature',
]);

/**
 * A card of a brew view: fields as rows, values side by side in a grid, or
 * the blocks of machine and devices.
 */
export interface BrewFieldGroup {
  readonly kind: 'rows' | 'grid' | 'blocks';
  readonly keys: readonly BrewFieldKey[];
}

/**
 * The cards of a layout (V5 T6 point 4). At least two of ground coffee,
 * water and brew temperature right after each other stand as a grid; with
 * ground coffee and water in it, the brew ratio follows the later of them
 * and stands nowhere else. All other fields are rows; a new card begins only
 * with a grid and with the blocks.
 */
export function brewFieldGroups(
  _layout: readonly BrewFieldKey[],
): BrewFieldGroup[] {
  const groups: BrewFieldGroup[] = [];
  let rows: BrewFieldKey[] = [];
  const endRows = () => {
    if (rows.length > 0) {
      groups.push({ kind: 'rows', keys: rows });
      rows = [];
    }
  };
  for (let start = 0; start < _layout.length;) {
    let end = start;
    while (end < _layout.length && GRID_FIELDS.has(_layout[end])) {
      end++;
    }
    if (end - start >= 2) {
      endRows();
      groups.push({ kind: 'grid', keys: withRatio(_layout.slice(start, end)) });
      start = end;
    } else if (_layout[start] === 'blocks') {
      endRows();
      groups.push({ kind: 'blocks', keys: ['blocks'] });
      start++;
    } else {
      rows.push(_layout[start]);
      start++;
    }
  }
  endRows();
  const ratioInGrid = groups.some(
    (group) => group.kind === 'grid' && group.keys.includes('brew_ratio'),
  );
  return ratioInGrid
    ? groups
        .map((group) =>
          group.kind === 'rows'
            ? {
                ...group,
                keys: group.keys.filter((key) => key !== 'brew_ratio'),
              }
            : group,
        )
        .filter((group) => group.keys.length > 0)
    : groups;
}

function withRatio(_keys: BrewFieldKey[]): BrewFieldKey[] {
  const dose = _keys.indexOf('grind_weight');
  const water = _keys.indexOf('brew_quantity');
  if (dose < 0 || water < 0) {
    return _keys;
  }
  const after = Math.max(dose, water) + 1;
  return [..._keys.slice(0, after), 'brew_ratio', ..._keys.slice(after)];
}

/** The groups before and after the blocks, which the views render once. */
export function aroundBlockGroups(_groups: readonly BrewFieldGroup[]): {
  before: readonly BrewFieldGroup[];
  after: readonly BrewFieldGroup[];
} {
  const blocks = _groups.findIndex((group) => group.kind === 'blocks');
  return blocks < 0
    ? { before: _groups, after: [] }
    : { before: _groups.slice(0, blocks), after: _groups.slice(blocks + 1) };
}
