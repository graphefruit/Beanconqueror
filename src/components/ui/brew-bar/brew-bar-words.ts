import type {
  BrewBarMain,
  BrewBarSide,
} from '../../../interfaces/brew/brew-bar';

/** Sign and words of a button beside the main button. */
export interface SideButton {
  readonly icon: string;
  /** The visible word, a translation key. */
  readonly word: string;
  /** The word where the line is too narrow for the other; the name contains it. */
  readonly short?: string;
  /** The name where it is not the word; it contains the word (voice control). */
  readonly name?: string;
  /** It goes away with its tap, as its time is taken or the brew goes on. */
  readonly once?: true;
}

export const SIDE: Readonly<Record<BrewBarSide, SideButton>> = {
  tare: {
    icon: 'beanconqueror-nodo-kitchen-scale-tare',
    word: 'BREW_BAR.TARE',
    name: 'BREW_BAR.TARE_NAME',
  },
  ignore: {
    icon: 'beanconqueror-nodo-kitchen-scale-pause',
    word: 'A11Y.IGNORE_SCALE_WEIGHT',
    name: 'A11Y.IGNORE_SCALE_WEIGHT',
  },
  bloom: {
    icon: 'beanconqueror-nodo-stopwatch',
    word: 'A11Y.SET_BLOOM_TIME',
    name: 'A11Y.SET_BLOOM_TIME',
    once: true,
  },
  drip: {
    icon: 'beanconqueror-nodo-droplet',
    word: 'A11Y.SET_FIRST_DRIP_TIME',
    name: 'A11Y.SET_FIRST_DRIP_TIME',
    once: true,
  },
  reset: {
    icon: 'beanconqueror-full-reset',
    word: 'BREW_BAR.RESET',
    name: 'A11Y.RESET_TIMER',
    once: true,
  },
  resume: {
    icon: 'beanconqueror-play',
    word: 'BREW_BAR.RESUME',
    name: 'A11Y.RESUME_TIMER',
    once: true,
  },
  rate: {
    icon: 'star-outline',
    word: 'BREW_DATA_RATING',
    name: 'BREW_DATA_RATING',
  },
  timer: {
    icon: 'beanconqueror-play',
    word: 'A11Y.START_TIMER',
    name: 'A11Y.START_TIMER',
    once: true,
  },
  waitForScale: {
    icon: 'beanconqueror-nodo-kitchen-scale-play',
    word: 'A11Y.START_LISTENING_TO_SCALE',
    name: 'A11Y.START_LISTENING_TO_SCALE',
    once: true,
  },
  stopWaiting: {
    icon: 'close-outline',
    word: 'BREW_BAR.STOP_WAITING',
    name: 'BREW_BAR.STOP_WAITING',
    once: true,
  },
};

/** Those of the main button. */
export interface MainButton {
  readonly icon?: string;
  /** The visible word, a translation key. */
  readonly word: string;
  /** The word where the line is too narrow for the other; the name contains it. */
  readonly short?: string;
  /** The name where it is not the word, a translation key. */
  readonly name?: string;
  readonly params?: Readonly<Record<string, unknown>>;
}

export const MAIN: Readonly<Record<BrewBarMain, MainButton>> = {
  start: {
    icon: 'beanconqueror-play',
    word: 'BREW_BAR.START',
    name: 'A11Y.START_TIMER',
  },
  waitForMachine: {
    word: 'BREW_BAR.WAIT_FOR_MACHINE',
    short: 'BREW_BAR.WAIT_SHORT',
    name: 'BREW_BAR.WAIT_FOR_MACHINE_SPOKEN',
  },
  waitForScale: {
    icon: 'beanconqueror-nodo-kitchen-scale-play',
    word: 'A11Y.START_LISTENING_TO_SCALE',
  },
  startNow: {
    word: 'BREW_BAR.START_NOW',
    short: 'BREW_BAR.START',
    name: 'BREW_BAR.START_NOW',
  },
  stopWaiting: {
    word: 'BREW_BAR.STOP_WAITING',
    short: 'BREW_BAR.STOP_WAITING_SHORT',
    name: 'BREW_BAR.STOP_WAITING',
  },
  finish: { word: 'BREW_BAR.FINISH' },
  import: { word: 'SHOT_IMPORT.TITLE' },
  save: { word: 'SAVE' },
};
