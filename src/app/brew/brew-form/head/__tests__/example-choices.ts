import type { FieldView } from '../../../../../stores/brews/field-view';
import type { BrewChoices } from '../bean-amounts';
import type { ChoiceView } from '../choice-view';

/** What a brew is made with, as the head gets it, for its specs. */

export const DOSE: FieldView = {
  key: 'grind_weight',
  label: 'BREW_CARD_GRIND_WEIGHT',
  text: '18',
  number: 18,
  unit: 'g',
  unitSaid: 'Gramm',
  from: 'own',
  state: 'open',
  keyboard: 'decimal',
  fresh: false,
  tools: ['scale'],
};
export const BEAN_WEIGHT: FieldView = {
  ...DOSE,
  key: 'bean_weight_in',
  label: 'BREW_CARD_BEAN_WEIGHT_IN',
  text: '20',
  number: 20,
};

export const KIAMBU: ChoiceView = {
  kind: 'bean',
  sort: 'Bohne',
  name: 'Kiambu AA',
  notes: [{ text: '178\u00a0g' }, { text: '14 Tage' }],
  picture: { icon: 'beanconqueror-nodo-coffee-bean' },
  roast: 2,
  state: 'chosen',
};
export const SANREMO: ChoiceView = {
  kind: 'method',
  sort: 'Zubereitung',
  name: 'Sanremo YOU',
  notes: [{ text: 'Espresso' }, { text: 'verbunden' }],
  picture: { icon: 'beanconqueror-preparation-sanremo-you' },
  state: 'chosen',
};
export const NICHE: ChoiceView = {
  kind: 'mill',
  sort: 'Mühle',
  name: 'Niche Zero',
  notes: [{ text: 'zuletzt 14,5' }],
  picture: { icon: 'beanconqueror-mill-electric' },
  state: 'chosen',
};

export const ONE_BEAN: BrewChoices = {
  beans: [{ choice: KIAMBU, amounts: [DOSE] }],
  sums: {},
  method: SANREMO,
  mill: NICHE,
};
export const TWO_BEANS: BrewChoices = {
  ...ONE_BEAN,
  beans: [
    { choice: { ...KIAMBU, sort: 'Bohne 1 von 2' }, amounts: [DOSE] },
    {
      choice: { ...KIAMBU, sort: 'Bohne 2 von 2', name: 'Guji' },
      amounts: [{ ...DOSE, text: '', number: undefined }],
    },
  ],
  sums: { together: [{ name: 'Dosis', text: '18\u00a0g' }] },
};
