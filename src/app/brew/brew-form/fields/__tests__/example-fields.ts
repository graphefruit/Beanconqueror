import type { FieldView } from '../../../../../stores/brews/field-view';

/** Fields as their rule gives them in German, for the specs of the parts that show them. */

const OPEN = { from: 'own', state: 'open', fresh: false, tools: [] } as const;

export const SPEED: FieldView = {
  ...OPEN,
  key: 'mill_speed',
  label: 'BREW_FIELD.MILL_SPEED',
  text: '900',
  number: 900,
  unit: 'U/min',
  unitSaid: 'Umdrehungen pro Minute',
  keyboard: 'decimal',
};

export const BEANS_IN: FieldView = {
  ...OPEN,
  key: 'bean_weight_in',
  label: 'BREW_CARD_BEAN_WEIGHT_IN',
  text: '18,5',
  number: 18.5,
  unit: 'g',
  unitSaid: 'Gramm',
  keyboard: 'decimal',
};

export const BREW_TIME: FieldView = {
  ...OPEN,
  key: 'brew_time',
  label: 'BREW_DATA_TIME',
  text: '0:28',
  keyboard: 'numeric',
};

export const BLOOM: FieldView = {
  ...OPEN,
  key: 'coffee_blooming_time',
  label: 'BREW_DATA_COFFEE_BLOOMING_TIME',
  text: '0:35',
  keyboard: 'numeric',
};

export const RATIO: FieldView = {
  ...OPEN,
  key: 'brew_ratio',
  label: 'BREW_INFORMATION_BREW_RATIO',
  text: '1\u00a0:\u00a02',
  from: 'computed',
  state: 'readonly',
};

export const GRIND: FieldView = {
  ...OPEN,
  key: 'grind_size',
  label: 'BREW_DATA_GRIND_SIZE',
  text: '24',
  unit: 'Klicks',
  keyboard: 'text',
};

export const NOTE: FieldView = {
  ...OPEN,
  key: 'note',
  label: 'BREW_DATA_NOTES',
  text: '',
  from: 'empty',
  keyboard: 'text',
};

export const COFFEE_TYPE: FieldView = {
  ...OPEN,
  key: 'coffee_type',
  label: 'BREW_DATA_COFFEE_TYPE',
  text: 'Ristretto',
  keyboard: 'text',
};

export const MILL_TIMER: FieldView = {
  ...OPEN,
  key: 'mill_timer',
  label: 'BREW_DATA_MILL_TIMER',
  text: '0:12',
  keyboard: 'numeric',
};

export const WATER: FieldView = {
  ...OPEN,
  key: 'water',
  label: 'BREW_DATA_WATER',
  text: 'Pure Coffee Water',
};

export const TOOLS: FieldView = {
  ...OPEN,
  key: 'method_of_preparation_tool',
  label: 'BREW_DATA_PREPARATION_METHOD_TOOL',
  text: 'Hario Tabbed',
};

export const VESSEL: FieldView = {
  ...OPEN,
  key: 'vessel',
  label: 'BREW_DATA_VESSEL',
  text: 'Hario Kanne 600',
  note: '238\u00a0g abgezogen',
};

export const BEVERAGE: FieldView = {
  ...OPEN,
  key: 'brew_beverage_quantity',
  label: 'BREW_DATA_BREW_BEVERAGE_QUANTITY',
  text: '221,5',
  number: 221.5,
  unit: 'g',
  unitSaid: 'Gramm',
  keyboard: 'decimal',
  tools: ['scale', 'amounts'],
};

export const TDS: FieldView = {
  ...OPEN,
  key: 'tds',
  label: 'BREW_CARD_TDS',
  text: '1,38',
  number: 1.38,
  unit: '%',
  unitSaid: 'Prozent',
  keyboard: 'decimal',
  tools: ['refractometer', 'brixCalculator'],
};

export const YIELD: FieldView = {
  ...OPEN,
  key: 'calculated_extraction_yield',
  label: 'BREW_CARD_EXTRACTION_YIELD',
  text: '21',
  unit: '%',
  unitSaid: 'Prozent',
  from: 'computed',
  state: 'readonly',
  tools: ['extractionChart'],
};

/** The same field with nothing in it. */
export function missing(field: FieldView): FieldView {
  return { ...field, text: '', number: undefined, from: 'empty' };
}
