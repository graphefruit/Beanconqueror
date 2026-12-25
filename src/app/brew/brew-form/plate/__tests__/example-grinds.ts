import type { EarlierGrind, GrindView } from '../grind-view';
import type { PlateNumber } from '../recipe-view';
import { missing } from './example-recipes';
import { COMANDANTE, NICHE } from './example-strip';

/** The five kinds of grind size as the plate gets them, for the specs of its parts. */

const SIZE: PlateNumber = {
  field: 'grind_size',
  label: 'BREW_DATA_GRIND_SIZE',
  text: '14,5',
  number: 14.5,
  state: 'open',
  fresh: false,
  inWords: true,
};

function earlier(...texts: string[]): EarlierGrind[] {
  return texts.map((text) => ({ text, said: text, stored: text }));
}

export const NUMBER: GrindView = {
  size: SIZE,
  mill: NICHE,
  finer: '14',
  coarser: '15',
  last: earlier('14', '16'),
  isOfOtherBean: false,
};

export const CLICKS: GrindView = {
  size: {
    ...SIZE,
    text: '24',
    number: 24,
    unit: 'Klicks',
    isNamedByUnit: true,
  },
  mill: COMANDANTE,
  finer: '23 Klicks',
  coarser: '25 Klicks',
  last: earlier('23', '25'),
  isOfOtherBean: false,
};

export const TURNS: GrindView = {
  ...NUMBER,
  size: { ...SIZE, text: '2.4.7', number: 247 },
  mill: { ...COMANDANTE, name: '1Zpresso J-Max', detail: undefined },
  finer: '2.4.6',
  coarser: '2.4.8',
  last: earlier('2.4.2'),
};

export const MICRONS: GrindView = {
  ...NUMBER,
  size: { ...SIZE, text: '640', number: 640, unit: 'µm', isNamedByUnit: true },
  mill: { ...NICHE, name: 'Motto 80' },
  finer: '630 Mikrometer',
  coarser: '650 Mikrometer',
  last: earlier('600', '700'),
};

/** Nothing is set yet, so three of the earlier ones have room. */
export const NONE: GrindView = {
  size: missing(SIZE),
  mill: NICHE,
  last: earlier('14,5', '14', '16'),
  isOfOtherBean: false,
};

/** Typed for the grinder that the brew had before. */
export const FOREIGN: GrindView = {
  size: { ...SIZE, text: '13', number: undefined },
  mill: COMANDANTE,
  hint: 'von dir · für Niche Zero',
  last: [],
  isOfOtherBean: false,
};
