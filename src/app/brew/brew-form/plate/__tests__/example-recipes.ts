import type { PlateNumber, RecipeView } from '../recipe-view';

/** Numbers and recipes of the plate as its rule gives them, for the specs of its parts. */

const OPEN = { state: 'open', fresh: false } as const;

export const DOSE: PlateNumber = {
  ...OPEN,
  field: 'grind_weight',
  label: 'BREW_CARD_GRIND_WEIGHT',
  text: '18',
  number: 18,
  unit: 'g',
  unitSaid: 'Gramm',
  fromScale: 'A11Y.SET_GRIND_DOSE_FROM_SCALE',
};

export const STOP: PlateNumber = {
  ...OPEN,
  label: 'PREPARATION_MACHINE_STOP_AT_WEIGHT',
  short: 'BREW_PLATE.STOP',
  text: '36',
  number: 36,
  unit: 'g',
  unitSaid: 'Gramm',
};

export const WATER: PlateNumber = {
  ...OPEN,
  field: 'brew_quantity',
  label: 'BREW_DATA_BREW_QUANTITY',
  short: 'BREW_PLATE.WATER',
  text: '250',
  number: 250,
  unit: 'g',
  unitSaid: 'Gramm',
  fromScale: 'A11Y.SET_BREW_WATER_QUANTITY_FROM_SCALE',
};

export const TEMPERATURE: PlateNumber = {
  ...OPEN,
  field: 'brew_temperature',
  label: 'BREW_DATA_BREW_TEMPERATURE',
  short: 'BREW_PLATE.TEMPERATURE',
  text: '93',
  number: 93,
  unit: '°C',
  unitSaid: 'Grad Celsius',
};

export const GRIND: PlateNumber = {
  ...OPEN,
  field: 'grind_size',
  label: 'BREW_DATA_GRIND_SIZE',
  text: '22',
  inWords: true,
};

/** The same place with nothing in it yet. */
export function missing(number: PlateNumber): PlateNumber {
  return { ...number, text: '', number: undefined };
}

export const ESPRESSO: RecipeView = {
  dose: DOSE,
  target: STOP,
  beside: TEMPERATURE,
  ratio: { shown: '1\u00a0:\u00a02', spoken: '1 zu 2' },
  way: 'bar',
};

export const FILTER: RecipeView = {
  dose: { ...DOSE, text: '15', number: 15 },
  target: WATER,
  beside: { ...TEMPERATURE, text: '94', number: 94 },
  ratio: { shown: '1\u00a0:\u00a016,7', spoken: '1 zu 16,7' },
  way: 'bar',
};

/** The first brew of all, without a scale. */
export const FIRST: RecipeView = {
  grind: missing(GRIND),
  dose: { ...missing(DOSE), fromScale: undefined },
  target: { ...missing(WATER), fromScale: undefined },
  way: 'arrow',
};
