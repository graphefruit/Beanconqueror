import type {
  BrewBarButtons,
  BrewBarMain,
  BrewBarMark,
  BrewBarSide,
} from '../../../interfaces/brew/brew-bar';
import { MAIN, MainButton, SIDE, SideButton } from './brew-bar-words';
import { HELD, PREINFUSION, ROUND_MAIN, ROUND_SIDE } from './round-bar-words';

/** A button beside the main one as the bar shows it. */
export interface SideKey extends SideButton {
  readonly action: BrewBarSide;
  /** One that takes the place of another is the same element, and keeps the focus. */
  readonly place: string;
  readonly isBlocked: boolean;
  /** Of a mark that is set; it stands where the sign was. */
  readonly time?: string;
}

/** The main button as the bar shows it. */
export interface MainKey extends MainButton {
  readonly action: BrewBarMain;
  /** It cannot be pressed, and its word says why. */
  readonly isHeld: boolean;
  readonly secondsLeft?: number;
  /** The machine it waits for: only said, as there is no room to show it. */
  readonly machine?: unknown;
}

export function isMark(side: BrewBarSide): side is BrewBarMark {
  return side === 'bloom' || side === 'drip';
}

export function sideKeysOf(
  { side, blocked, times, preinfusion }: BrewBarButtons,
  isRound: boolean,
): readonly SideKey[] {
  const words = isRound ? ROUND_SIDE : SIDE;
  // Two marks side by side stay where they are; a single one gives way to the next.
  const isShared = isRound && side.filter(isMark).length === 1;
  return side.map((action) => ({
    ...(preinfusion && action === 'bloom' ? PREINFUSION : words[action]),
    action,
    place: isShared && isMark(action) ? 'mark' : action,
    isBlocked: blocked?.includes(action) ?? false,
    time: isMark(action) ? times?.[action] : undefined,
  }));
}

export function mainKeyOf(
  { main, mainLabel, held }: BrewBarButtons,
  isRound: boolean,
): MainKey {
  if (held) {
    const { why, key, secondsLeft } = held;
    const isCounting = secondsLeft !== undefined;
    const word = why === 'delay' && !isCounting ? HELD.start : HELD[why];
    return { action: main, isHeld: true, word: key ?? word, secondsLeft };
  }
  const button = (isRound ? ROUND_MAIN : MAIN)[main];
  const isNamed = isRound && main === 'waitForMachine';
  return {
    ...button,
    action: main,
    isHeld: false,
    word: mainLabel?.key ?? button.word,
    name: mainLabel?.spokenKey ?? button.name,
    params: mainLabel?.params,
    machine: isNamed ? mainLabel?.params.machine : undefined,
  };
}
