import moment from 'moment';

import { IListViewBrewParameter } from '../../interfaces/parameter/iBrewParameter';
import { CARD_FIELD_MAX } from '../core/card-field-rules';
import { BrewOrderField } from './brew-field-order-rules';
import { brewFieldInForm, BrewFieldSets } from './brew-field-summary-rules';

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

/** Open: at most four more chosen values, then the note and the graph. */
const MORE = 4;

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
  return CARD_ORDER.flatMap((field) => {
    const param = paramOf(field, espresso);
    return param && !(espresso && param === 'brew_quantity') ? [param] : [];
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

/**
 * The values of a brew: those the user chose for the card (`visible`, of the
 * method or of the settings, at most `CARD_FIELD_MAX`) whose fields are in the
 * form (`sets`) and that have a value (`has`). The first six are on the closed
 * card, the next four on the open one, for choices stored before the limit.
 * Ratio and yield stand beside the values they come from. A field out of the
 * form keeps its choice, which counts again once the field is back.
 */
export function brewCardFields(
  visible: (param: CardParam) => boolean,
  has: (field: BrewCardField) => boolean,
  sets: Pick<BrewFieldSets, 'manage_parameters'>,
  espresso: boolean,
): { short: BrewCardField[]; more: BrewCardField[] } {
  const inForm = (field: BrewCardField) =>
    formFields(field, espresso).every((key) =>
      brewFieldInForm(sets, key, espresso),
    );
  const chosen = CARD_ORDER.filter((field) => {
    const param = paramOf(field, espresso);
    return param !== undefined && visible(param) && inForm(field) && has(field);
  });
  const groups = [
    chosen.slice(0, CARD_FIELD_MAX),
    chosen.slice(CARD_FIELD_MAX, CARD_FIELD_MAX + MORE),
  ];
  const [short, more] = groups.map((group, index) =>
    CARD_ORDER.filter((field) => {
      const from = derivedFrom(field);
      if (!from) {
        return group.includes(field);
      }
      const shown = groups.slice(0, index + 1).flat();
      return (
        from.every((source) => shown.includes(source)) &&
        from.some((source) => group.includes(source)) &&
        inForm(field) &&
        has(field)
      );
    }),
  );
  return { short, more };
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
  tds: 'BREW_DATA_TDS',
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
  bean_age_by_brew_date: 'BREW_INFORMATION_BEAN_AGE',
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

/**
 * When a brew was made, for the line under its name: "Today", "Yesterday"
 * or the date in the format of the settings, and the time.
 */
export function brewWhen(
  at: number,
  dateFormat: string,
  words: { readonly today: string; readonly yesterday: string },
  now: moment.Moment = moment(),
): { date: string; time: string } {
  const made = moment.unix(at);
  const days = now
    .clone()
    .startOf('day')
    .diff(made.clone().startOf('day'), 'days');
  const date =
    days === 0
      ? words.today
      : days === 1
        ? words.yesterday
        : made.format(dateFormat);
  return { date, time: made.format('HH:mm') };
}
