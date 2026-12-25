import type {
  BrewBarHold,
  BrewBarMain,
  BrewBarSide,
} from '../../../interfaces/brew/brew-bar';
import { MAIN, MainButton, SIDE, SideButton } from './brew-bar-words';

/**
 * Signs and words of the round bar, whose words stay on a narrow screen. A button that it
 * never has keeps those of the other bar.
 */
export const ROUND_SIDE: Readonly<Record<BrewBarSide, SideButton>> = {
  ...SIDE,
  tare: {
    icon: 'beanconqueror-nodo-kitchen-scale-tare',
    word: 'BREW_BAR.TARE',
    name: 'BREW_BAR.TARE_NAME',
  },
  timer: {
    icon: 'beanconqueror-nodo-stopwatch-play',
    word: 'BREW_BAR.TIMER',
    name: 'A11Y.START_TIMER',
  },
  // Beside "Import brew" a phone has room for one short word; the sign says for what.
  waitForScale: {
    icon: 'beanconqueror-nodo-kitchen-scale-play',
    word: 'BREW_BAR.WAIT_FOR_SCALE',
    short: 'BREW_BAR.WAIT_SHORT',
    name: 'BREW_BAR.WAIT_FOR_SCALE',
  },
  stopWaiting: { icon: 'close-outline', word: 'CANCEL' },
  bloom: {
    icon: 'beanconqueror-nodo-stopwatch',
    word: 'GRAPH_MARK_BLOOM_SHORT',
    name: 'BREW_BAR.SET_BLOOM',
  },
  drip: {
    icon: 'beanconqueror-nodo-droplet',
    word: 'BREW_DETAIL_FIRST_DRIP',
    short: 'BREW_BAR.FIRST_DRIP_SHORT',
    name: 'BREW_BAR.SET_FIRST_DRIP',
  },
  resume: {
    icon: 'play-outline',
    word: 'BREW_BAR.RESUME',
    name: 'A11Y.RESUME_TIMER',
  },
};

/** The bloom of an espresso. */
export const PREINFUSION: SideButton = {
  icon: 'beanconqueror-nodo-stopwatch',
  word: 'GRAPH_MARK_PREINFUSION_SHORT',
  name: 'BREW_BAR.SET_PREINFUSION',
};

export const ROUND_MAIN: Readonly<Record<BrewBarMain, MainButton>> = {
  ...MAIN,
  start: {
    icon: 'play-outline',
    word: 'BREW_BAR.START',
    name: 'BREW_BAR.START_NAME',
  },
  waitForMachine: {
    icon: 'beanconqueror-nodo-coffee-maker',
    word: 'BREW_BAR.WAIT_FOR_MACHINE',
    short: 'BREW_BAR.WAIT_FOR_MACHINE_SHORT',
  },
  waitForScale: {
    icon: 'beanconqueror-nodo-kitchen-scale-play',
    word: 'BREW_BAR.WAIT_FOR_SCALE',
    short: 'BREW_BAR.WAIT_FOR_SCALE_SHORT',
  },
  startNow: { icon: 'play-outline', word: 'BREW_BAR.START_NOW' },
  finish: { icon: 'stop-outline', word: 'BREW_BAR.FINISH' },
};

/** What the main button says while it cannot be pressed. */
export const HELD: Readonly<Record<BrewBarHold['why'], string>> = {
  machine: 'BREW_BAR.LOOKS_FOR_MACHINE',
  scale: 'BREW_BAR.TARES',
  delay: 'BREW_BAR.STARTS_IN',
  start: 'BREW_BAR.STARTS',
};
