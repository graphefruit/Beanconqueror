import type { ChosenView } from '../chosen-view';
import type { StripBean } from '../strip-rules';

/** What a brew is made with, for the specs of the plate. */

export const DATERRA: StripBean = {
  bean: 'daterra',
  name: 'Daterra Sweet Collection',
  apart: '',
  roast: 4,
  rest: { text: 'noch 620\u00a0g', short: '620\u00a0g' },
  isLow: false,
  age: '12 Tage alt',
};

export const KIAMBU: StripBean = {
  bean: 'kiambu',
  name: 'Kiambu AA',
  apart: '',
  photo: 'photo.jpg',
  roast: 2,
  rest: { text: 'noch 178\u00a0g', short: '178\u00a0g' },
  isLow: false,
  age: '14 Tage alt',
};

/** A name as long as they come, and a dose larger than what is left. */
export const GESHA: StripBean = {
  ...KIAMBU,
  name: 'Ethiopia Gesha Village Lot 74 Anaerobic Natural',
  rest: { text: 'nur noch 14\u00a0g', short: 'nur noch 14\u00a0g' },
  isLow: true,
  tooMuch: 'nur noch 14\u00a0g in der Packung',
};

export const SANREMO: ChosenView = {
  name: 'Sanremo YOU',
  picture: { icon: 'beanconqueror-preparation-sanremo-you' },
};

export const V60: ChosenView = {
  name: 'V60',
  picture: { icon: 'beanconqueror-preparation-v60' },
};

export const SWITCH: ChosenView = {
  name: 'Hario Switch 03 mit Metallfilter im Büro',
  picture: { icon: 'beanconqueror-preparation-hario-switch' },
};

export const NICHE: ChosenView = {
  name: 'Niche Zero',
  picture: { icon: 'beanconqueror-mill-electric' },
};

export const COMANDANTE: ChosenView = {
  name: 'Comandante C40',
  detail: 'Red Clix',
  picture: { icon: 'beanconqueror-mill-hand' },
};
