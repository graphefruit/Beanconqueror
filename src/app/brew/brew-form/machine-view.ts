import type { BrewBarLabel } from '../../../interfaces/brew/brew-bar';
import { sentenceText, type Sentence } from '../../../interfaces/i18n/sentence';
import type { DeviceWords } from '../../../stores/brews/device-text';
import type { ChosenLine, MachineLine } from '../machines/machine-face';
import type { BrewAtMachine } from './brew-at-machine';

/** What the machine of a brew shows in the form, each left out where it shows nothing. */
export interface MachineView {
  readonly line?: MachineLine;
  /** Of the live view: "Sanremo YOU · P1". */
  readonly title?: string;
  /** "Start P1". */
  readonly startLabel?: BrewBarLabel;
}

/** The same for each kind of machine, with what is special to it from its face. */
export function machineView(
  at: BrewAtMachine,
  words: DeviceWords,
): MachineView {
  const { chosen, name, face, method, facts } = at;
  if (!name) {
    return {};
  }
  const program =
    chosen && !isAway(at)
      ? face.program?.(chosen.params, facts, words)
      : undefined;
  const startLabel =
    chosen && facts.connected
      ? face.startWord?.(chosen.params, facts)
      : undefined;
  return {
    line: lineOf(at, words),
    ...(program && { title: `${method} · ${program}` }),
    ...(startLabel && { startLabel }),
  };
}

/** Out of reach for a shot that is still to come, or runs: afterwards nothing depends on it. */
function isAway({ stands, facts }: BrewAtMachine): boolean {
  return stands?.warn === true && facts.phase !== 'done';
}

function lineOf(at: BrewAtMachine, words: DeviceWords): MachineLine {
  const { name, stands } = at;
  const { title, below } = chosenLine(at, words);
  const state = stands?.state ?? '';
  const isNamed = title === name;
  const standing =
    state && !isNamed
      ? words.t('BREW_DEVICE.NAME_AND_STATE', { name, state })
      : state;
  return {
    title,
    below,
    state,
    warn: isAway(at),
    said: spoken([title, below, standing]),
  };
}

function chosenLine(at: BrewAtMachine, words: DeviceWords): ChosenLine {
  const { chosen, name, face, facts } = at;
  if (isAway(at)) {
    return { title: name, below: words.t('BREW_MACHINE.BY_HAND') };
  }
  return (
    (chosen && face.line?.(chosen.params, facts, words)) ?? {
      title: name,
      below: '',
    }
  );
}

/** A dot is not heard, so there is a comma for each. */
function spoken(parts: readonly Sentence[]): string {
  return parts
    .map(sentenceText)
    .filter((text) => text !== '')
    .join(', ')
    .replaceAll(' · ', ', ');
}
