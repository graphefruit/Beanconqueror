import moment from 'moment';

import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { IListViewBrewParameter } from '../../interfaces/parameter/iBrewParameter';
import { ICardView } from '../../interfaces/parameter/iCardView';
import {
  CardLevel,
  CardLevelChange,
  cardLevelKeys,
  CardLevelSection,
  cardLevelSections,
  CardLevelSource,
  cardOrder,
  changedPart,
} from '../core/card-level-rules';
import { storedSeconds } from '../core/local-day';
import { DeepReadonly } from '../core/read-only';
import { timeText } from '../core/value-text';
import { lastUsedText } from '../mills/mill-card-rules';
import { BrewOrderField } from './brew-field-order-rules';
import {
  brewFieldInForm,
  brewFieldListed,
  BrewFieldSets,
  switchedOn,
} from './brew-field-summary-rules';
import { EquipmentUsage, lastUseOf } from './brew-usage-rules';

/**
 * The values of a brew card (V5 T1), as pure functions: the values the user
 * chose, at most six, on the closed card; the rest is in the detail.
 */

/**
 * A value of the card. `quantity` is the brew quantity, of an espresso the
 * beverage quantity; `other_quantity` is the other one.
 */
export type BrewCardField =
  | 'rating'
  | 'grind_weight'
  | 'quantity'
  | 'ratio'
  | 'brew_time'
  | 'grind_size'
  | 'brew_temperature'
  | 'tds'
  | 'ey'
  | 'mill'
  | 'coffee_first_drip_time'
  | 'coffee_blooming_time'
  | 'other_quantity'
  | 'bean_weight_in'
  | 'mill_timer'
  | 'water'
  | 'pressure_profile'
  | 'vessel'
  | 'coffee_type'
  | 'coffee_concentration'
  | 'method_of_preparation_tool'
  | 'bean_age_by_brew_date'
  | 'brew_temperature_time';

export type CardParam = keyof IListViewBrewParameter;

/**
 * The values in the order of the card (V5 T1: "Kiambu AA", rating, dose,
 * quantity, ratio, time, grind size; open temperature, TDS, yield, grinder).
 * Quantities follow the method: of an espresso `quantity` is the beverage.
 */
const CARD_ORDER: readonly BrewCardField[] = [
  'rating',
  'grind_weight',
  'quantity',
  'ratio',
  'brew_time',
  'grind_size',
  'brew_temperature',
  'tds',
  'ey',
  'mill',
  'coffee_first_drip_time',
  'coffee_blooming_time',
  'other_quantity',
  'bean_weight_in',
  'mill_timer',
  'water',
  'pressure_profile',
  'vessel',
  'coffee_type',
  'coffee_concentration',
  'method_of_preparation_tool',
  'bean_age_by_brew_date',
  'brew_temperature_time',
];

/**
 * Values worked out from others, with no switch of their own: they stand
 * beside the values they come from and take no place of the six.
 */
const DERIVED: Readonly<Record<'ratio' | 'ey', readonly BrewCardField[]>> = {
  ratio: ['grind_weight', 'quantity'],
  ey: ['tds'],
};

function derivedFrom(
  field: BrewCardField,
): readonly BrewCardField[] | undefined {
  return field === 'ratio' || field === 'ey' ? DERIVED[field] : undefined;
}

/** The switch of the list view that shows a chosen value. */
function paramOf(
  field: BrewCardField,
  espresso: boolean,
): CardParam | undefined {
  if (field === 'ratio' || field === 'ey') {
    return undefined;
  }
  if (field === 'quantity') {
    return espresso ? 'brew_beverage_quantity' : 'brew_quantity';
  }
  if (field === 'other_quantity') {
    return espresso ? 'brew_quantity' : 'brew_beverage_quantity';
  }
  return field;
}

/**
 * The switches a user chooses the values of the card with; `espresso` has no
 * water amount of its own to show.
 */
export function brewCardParams(espresso: boolean): CardParam[] {
  return allParams(espresso).filter(
    (param) => !(espresso && param === 'brew_quantity'),
  );
}

/**
 * Every switch of a value in the order of the card of the style. The views
 * of the template serve espresso and filter alike, so both know the same
 * switches: what one writes, the other reads unchanged.
 */
function allParams(espresso: boolean): CardParam[] {
  return CARD_ORDER.flatMap((field) => {
    const param = paramOf(field, espresso);
    return param ? [param] : [];
  });
}

/**
 * The fields of the form a value comes from. A value worked out of others
 * needs all of them: the card shows nothing the form no longer records.
 */
function formFields(
  field: BrewCardField,
  espresso: boolean,
): readonly BrewOrderField[] {
  // Of an espresso the card's quantity is the beverage, the other the water.
  const quantity = espresso ? 'brew_beverage_quantity' : 'brew_quantity';
  const other = espresso ? 'brew_quantity' : 'brew_beverage_quantity';
  switch (field) {
    case 'quantity':
      return [quantity];
    case 'other_quantity':
      return [other];
    case 'ratio':
      return ['grind_weight', quantity];
    case 'ey':
      return ['tds', 'grind_weight', 'brew_beverage_quantity'];
    case 'bean_age_by_brew_date':
      return ['bean_type'];
    default:
      return [field];
  }
}

/** The value of the card each switch shows, of a filter brew and of an espresso. */
const FIELD_OF = [false, true].map(
  (espresso) =>
    new Map(
      CARD_ORDER.flatMap((field) => {
        const param = paramOf(field, espresso);
        return param ? [[param, field] as const] : [];
      }),
    ),
);

function fieldOf(
  param: CardParam,
  espresso: boolean,
): BrewCardField | undefined {
  return FIELD_OF[espresso ? 1 : 0].get(param);
}

function fieldsOf(
  params: readonly CardParam[],
  espresso: boolean,
): BrewCardField[] {
  return params.flatMap((param) => {
    const field = fieldOf(param, espresso);
    return field ? [field] : [];
  });
}

function inForm(
  field: BrewCardField,
  sets: Pick<BrewFieldSets, 'manage_parameters'>,
  espresso: boolean,
): boolean {
  return formFields(field, espresso).every((key) =>
    brewFieldInForm(sets, key, espresso),
  );
}

/** The sets the views of a brew card are read from: of the method or of the template. */
export interface BrewCardSets {
  readonly manage_parameters: object;
  readonly visible_list_view_parameters: object | undefined;
  readonly card_view?: DeepReadonly<ICardView>;
}

/** The quantity of a brew and the other one, swapped for an espresso. */
const QUANTITY_SWAP: Readonly<Partial<Record<string, CardParam>>> = {
  brew_quantity: 'brew_beverage_quantity',
  brew_beverage_quantity: 'brew_quantity',
};

/**
 * The stored compact view names the quantity of the brew as
 * `brew_quantity`, whatever kind of method wrote it: the template serves
 * filter and espresso alike. An espresso reads and writes it as its
 * beverage.
 */
function compactOfEspresso(
  view: DeepReadonly<ICardView> | undefined,
): DeepReadonly<ICardView> | undefined {
  const compact: unknown = view?.compact;
  return Array.isArray(compact)
    ? {
        ...view,
        // Keys are text; anything else is no key of the card.
        compact: compact
          .filter((key): key is string => typeof key === 'string')
          .map((key) => QUANTITY_SWAP[key] ?? key),
      }
    : view;
}

/**
 * What the views of a brew card are worked out from: the card switches are
 * standard, `card_view` the rest. A value whose field is out of the form
 * keeps its view and counts again once the field is back.
 */
export function brewCardSource(
  sets: BrewCardSets,
  espresso: boolean,
): CardLevelSource<CardParam> {
  return {
    keys: allParams(espresso),
    placed: [],
    standard: (param) =>
      switchedOn(sets.visible_list_view_parameters ?? {}, param),
    view: espresso ? compactOfEspresso(sets.card_view) : sets.card_view,
    // Compact as delivered is the recipe in one line: dose → quantity.
    compactDefault: [
      'grind_weight',
      paramOf('quantity', espresso) ?? 'brew_quantity',
    ],
    // The form decides what detailed shows; out of it nothing is shown.
    detailedDefault: () => true,
    inForm: (param) => {
      const field = fieldOf(param, espresso);
      return field !== undefined && inForm(field, sets, espresso);
    },
  };
}

/**
 * The groups of the editor of the views with the values a user chooses
 * for the card: an espresso has no water amount of its own, and the
 * temperature time only stays while the form records it.
 */
export function brewCardSections(
  sets: BrewCardSets,
  espresso: boolean,
): CardLevelSection<CardParam>[] {
  const listed = new Set(
    brewCardParams(espresso).filter(
      (param) =>
        param !== 'brew_temperature_time' || brewFieldListed(sets, param),
    ),
  );
  return cardLevelSections(brewCardSource(sets, espresso)).map((section) => ({
    ...section,
    rows: section.rows.filter((row) => listed.has(row.key)),
  }));
}

/**
 * The values in the order of the card. Ratio and yield follow the last of
 * the values they come from.
 */
function fieldOrder(
  source: CardLevelSource<CardParam>,
  espresso: boolean,
): BrewCardField[] {
  const order = fieldsOf(cardOrder(source), espresso);
  for (const [derived, from] of Object.entries(DERIVED)) {
    const at = Math.max(...from.map((source) => order.indexOf(source)));
    order.splice(at + 1, 0, derived as BrewCardField);
  }
  return order;
}

function levelFields(
  source: CardLevelSource<CardParam>,
  level: CardLevel,
  has: (field: BrewCardField) => boolean,
  sets: Pick<BrewFieldSets, 'manage_parameters'>,
  espresso: boolean,
): { short: BrewCardField[]; more: BrewCardField[] } {
  const shows = (field: BrewCardField) =>
    inForm(field, sets, espresso) && has(field);
  // Compact and standard keep a fixed place for a value the brew lacks, so
  // every card of the list is alike; detailed and an open card leave it out.
  const holds = level !== 'detailed';
  const held = (field: BrewCardField) => holds && inForm(field, sets, espresso);
  const byParam =
    (test: (field: BrewCardField) => boolean) => (param: CardParam) => {
      const field = fieldOf(param, espresso);
      return field !== undefined && test(field);
    };
  const keys = cardLevelKeys(source, level, byParam(shows), {
    held: byParam(held),
    // The rating of an open card stands in its head, not among its values.
    free: (param) => param === 'rating',
  });
  const groups = [keys.short, keys.more].map((group) =>
    fieldsOf(group, espresso),
  );
  const order = fieldOrder(source, espresso);
  const [short, more] = groups.map((group, index) =>
    order.filter((field) => {
      const from = derivedFrom(field);
      if (!from) {
        return group.includes(field);
      }
      const shown = groups.slice(0, index + 1).flat();
      // Compact keeps one line: ratio and yield join it only when open,
      // once all values they come from show.
      const placed =
        level === 'compact'
          ? index === 1 && from.every((one) => shown.includes(one))
          : from.every((one) => shown.includes(one)) &&
            from.some((one) => group.includes(one));
      return placed && (shows(field) || (index === 0 && held(field)));
    }),
  );
  return { short, more };
}

/**
 * The names (label keys) of the values a card of `sets` shows closed in
 * `level` when it has them all; ratio and yield are left out, as they take
 * no place.
 */
export function brewLevelLabels(
  sets: BrewCardSets,
  level: CardLevel,
  espresso: boolean,
): string[] {
  return brewLevelFields(sets, level, () => true, espresso)
    .short.filter((field) => !derivedFrom(field))
    .map((field) => brewCardLabel(field, espresso));
}

/**
 * Whether the template serves espresso: every current method that follows
 * it is an espresso machine. Its values are then named as an espresso card
 * names them.
 */
export function templateIsEspresso(
  methods: readonly {
    readonly use_custom_parameters?: boolean;
    readonly style_type?: PREPARATION_STYLE_TYPE;
    readonly finished?: boolean;
  }[],
): boolean {
  const following = methods.filter(
    (method) => !method.use_custom_parameters && !method.finished,
  );
  return (
    following.length > 0 &&
    following.every(
      (method) => method.style_type === PREPARATION_STYLE_TYPE.ESPRESSO,
    )
  );
}

/**
 * The values of a brew in `level`: closed on the card, and open below it.
 * Only values whose fields are in the form (`sets`) and that have a value
 * (`has`). Ratio and yield stand beside the values they come from, from
 * standard on, and take no place.
 */
export function brewLevelFields(
  sets: BrewCardSets,
  level: CardLevel,
  has: (field: BrewCardField) => boolean,
  espresso: boolean,
): { short: BrewCardField[]; more: BrewCardField[] } {
  return levelFields(
    brewCardSource(sets, espresso),
    level,
    has,
    sets,
    espresso,
  );
}

/** A change of the views as the sets of a method or of the template store it. */
export interface BrewCardPatch {
  visible_list_view_parameters?: Partial<Record<CardParam, boolean>>;
  card_view?: ICardView<CardParam>;
}

/**
 * `change` as the fields of the method or the template it changes; of an
 * espresso its compact view names the quantity as stored (see
 * `compactOfEspresso`).
 */
export function brewCardPatch(
  change: CardLevelChange<CardParam>,
  espresso = false,
): BrewCardPatch {
  const view =
    espresso && change.view.compact
      ? (compactOfEspresso(change.view) as ICardView<CardParam>)
      : change.view;
  return {
    ...changedPart('visible_list_view_parameters', change.standard),
    ...changedPart('card_view', view),
  };
}

/** Whether an open card shows the note: switched on and in the form. */
export function brewCardNoteShown(
  visible: boolean,
  sets: Pick<BrewFieldSets, 'manage_parameters'>,
): boolean {
  return visible && brewFieldInForm(sets, 'note', false);
}

/** The name of each value on the card; the unit stands with the value. */
export const BREW_CARD_LABELS: Readonly<Record<BrewCardField, string>> = {
  rating: 'BREW_DATA_RATING',
  grind_weight: 'BREW_CARD_GRIND_WEIGHT',
  quantity: 'BREW_DATA_BREW_QUANTITY',
  ratio: 'BREW_INFORMATION_BREW_RATIO',
  brew_time: 'BREW_DATA_TIME',
  grind_size: 'BREW_DATA_GRIND_SIZE',
  brew_temperature: 'BREW_DATA_BREW_TEMPERATURE',
  tds: 'BREW_CARD_TDS',
  ey: 'BREW_CARD_EXTRACTION_YIELD',
  mill: 'BREW_DATA_MILL',
  coffee_first_drip_time: 'BREW_DATA_COFFEE_FIRST_DRIP_TIME',
  coffee_blooming_time: 'BREW_DATA_COFFEE_BLOOMING_TIME',
  other_quantity: 'BREW_DATA_BREW_BEVERAGE_QUANTITY',
  bean_weight_in: 'BREW_CARD_BEAN_WEIGHT_IN',
  mill_timer: 'BREW_DATA_MILL_TIMER',
  water: 'BREW_DATA_WATER',
  pressure_profile: 'BREW_DATA_PRESSURE_PROFILE',
  vessel: 'BREW_DATA_VESSEL',
  coffee_type: 'BREW_DATA_COFFEE_TYPE',
  coffee_concentration: 'BREW_DATA_COFFEE_CONCENTRATION',
  method_of_preparation_tool: 'BREW_DATA_PREPARATION_METHOD_TOOL',
  bean_age_by_brew_date: 'BREW_CARD_BEAN_AGE',
  brew_temperature_time: 'BREW_DATA_TEMPERATURE_TIME',
};

/**
 * The name of a value on the card: of an espresso `quantity` is the beverage
 * and `other_quantity` the water, as `quantities` of the card shows them.
 */
export function brewCardLabel(field: BrewCardField, espresso: boolean): string {
  if (espresso && field === 'quantity') {
    return BREW_CARD_LABELS.other_quantity;
  }
  if (espresso && field === 'other_quantity') {
    return BREW_CARD_LABELS.quantity;
  }
  return BREW_CARD_LABELS[field];
}

/** A method as the preview of the card chooses its brew from it. */
export interface PreviewMethod {
  readonly config: { readonly uuid: string };
  readonly use_custom_parameters: boolean;
  readonly finished?: boolean;
}

/**
 * The stored brew the preview of the card shows: the last of `method`, of
 * the template (no method) the last of the current methods that follow it.
 * Undefined without one.
 */
export function brewCardPreviewBrew(
  method: string | undefined,
  methods: readonly PreviewMethod[],
  usage: ReadonlyMap<string, EquipmentUsage>,
): Record<string, unknown> | undefined {
  const uuids =
    method !== undefined
      ? [method]
      : methods
          .filter((one) => !one.use_custom_parameters && !one.finished)
          .map((one) => one.config.uuid);
  let latest: EquipmentUsage | undefined;
  for (const uuid of uuids) {
    const used = usage.get(uuid);
    if (
      used &&
      (!latest || (lastUseOf(used) ?? 0) > (lastUseOf(latest) ?? 0))
    ) {
      latest = used;
    }
  }
  return latest?.lastBrew;
}

/** The name of the value a card switch shows, as the card names it. */
export function brewCardParamLabel(
  param: CardParam,
  espresso: boolean,
): string {
  const field = fieldOf(param, espresso);
  return field ? brewCardLabel(field, espresso) : param;
}

/**
 * When a brew was made, for the line under its name: "Today", "Yesterday"
 * or the date in the format of the settings, and the time as the app
 * language writes it; both '' for an imported brew without a time.
 */
export function brewWhen(
  at: number,
  dateFormat: string,
  t: (key: string) => string,
  language: string,
  now: moment.Moment,
): { date: string; time: string } {
  return {
    date: lastUsedText(storedSeconds(at), dateFormat, t, now) ?? '',
    time: timeText(at, language),
  };
}
