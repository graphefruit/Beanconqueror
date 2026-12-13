import moment from 'moment';

import { IListViewBrewParameter } from '../../interfaces/parameter/iBrewParameter';
import { BrewOrderField } from './brew-field-order-rules';
import { brewFieldInForm, BrewFieldSets } from './brew-field-summary-rules';

/**
 * The values of a brew card (V5 T1), as pure functions: at most six on the
 * closed card, at most four more when it is open; the rest is in the detail.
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

/** Closed: head and at most six values (V5 T1). */
const SHORT = 6;
/** Open: at most four more, then the note and the graph. */
const MORE = 4;

/**
 * The values in the order of the card (V5 T1: "Kiambu AA", rating, dose,
 * quantity, ratio, time, grind size; open temperature, TDS, yield, grinder),
 * each with the switch of the list view that shows it. Dose, quantity and
 * ratio have none: the card shows them while their fields are in the form.
 */
const CARD_ORDER: readonly (readonly [BrewCardField, CardParam | null])[] = [
  ['rating', 'rating'],
  ['grind_weight', null],
  ['quantity', null],
  ['ratio', null],
  ['brew_time', 'brew_time'],
  ['grind_size', 'grind_size'],
  ['brew_temperature', 'brew_temperature'],
  ['tds', 'tds'],
  ['ey', 'tds'],
  ['mill', 'mill'],
  ['coffee_first_drip_time', 'coffee_first_drip_time'],
  ['coffee_blooming_time', 'coffee_blooming_time'],
  ['other_quantity', 'brew_beverage_quantity'],
  ['bean_weight_in', 'bean_weight_in'],
  ['mill_timer', 'mill_timer'],
  ['water', 'water'],
  ['pressure_profile', 'pressure_profile'],
  ['vessel', 'vessel'],
  ['coffee_type', 'coffee_type'],
  ['coffee_concentration', 'coffee_concentration'],
  ['method_of_preparation_tool', 'method_of_preparation_tool'],
  ['bean_age_by_brew_date', 'bean_age_by_brew_date'],
  ['brew_temperature_time', 'brew_temperature_time'],
];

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
 * The values of a brew: those whose fields are in the form (`sets`, of the
 * method or of the settings), switched on in the list view (`visible`) and
 * with a value (`has`), the first six on the closed card, the next four on
 * the open one. A field out of the form keeps its switch of the list view,
 * which counts again once the field is back.
 */
export function brewCardFields(
  visible: (param: CardParam) => boolean,
  has: (field: BrewCardField) => boolean,
  sets: Pick<BrewFieldSets, 'manage_parameters'>,
  espresso: boolean,
): { short: BrewCardField[]; more: BrewCardField[] } {
  const shown = CARD_ORDER.filter(
    ([field, param]) =>
      formFields(field, espresso).every((key) =>
        brewFieldInForm(sets, key, espresso),
      ) &&
      (param === null || visible(param)) &&
      has(field),
  ).map(([field]) => field);
  return {
    short: shown.slice(0, SHORT),
    more: shown.slice(SHORT, SHORT + MORE),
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
