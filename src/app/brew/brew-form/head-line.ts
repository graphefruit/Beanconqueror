import type { BrewState } from '../../../brew-session/brew-session';
import type { BrewEntry } from '../../../stores/brews/brew-entry';
import { savedTime } from '../../../stores/brews/brew-entry-save-rules';
import {
  sourceLine,
  whenText,
  type SourceLine,
  type SourceWords,
} from '../../../stores/brews/brew-entry-source-rules';
import type { BrewFieldKey } from '../../../stores/brews/brew-fields';
import type { Told } from './told';

/** The line below the title of the form. */
export interface HeadLine extends SourceLine {
  /** What a tap on it tells; without it the line leads nowhere. */
  readonly leadsTo?: Told;
  /** The brew is recorded while its live view is closed. */
  readonly isRecording?: boolean;
}

/** What a form waits for as it saves its brew: the log of the machine, or the storage. */
export type SaveWait = 'log' | 'storage';

export const SAVE_WAITS: Readonly<Record<SaveWait, string>> = {
  log: 'BREW_SAVE.READS_LOG',
  storage: 'BREW_SAVE.RUNS',
};

export interface HeadLineFacts {
  readonly entry: BrewEntry;
  readonly state: BrewState;
  /** Those that the brew has, see `shownFields()`. */
  readonly fields: readonly BrewFieldKey[];
  readonly isLiveOpen: boolean;
  /** There is an earlier brew with its method, whose values it could have. */
  readonly hasEarlier: boolean;
  /** What it waits for as it is saved, once that takes some time. */
  readonly waitsFor?: SaveWait;
  /** When the brew was put aside as a draft, in unix seconds. */
  readonly keptAt?: number;
}

/** The keys of the text, and of the one where there is little room. */
type Doing = readonly [text: string, short: string];

/** What goes on with a brew that is under way, by its phase or by what it waits for. */
const DOING: Readonly<
  Partial<Record<BrewState['phase'] | 'scale' | 'machine', Doing>>
> = {
  starting: ['BREW_FORM.STARTS', 'BREW_FORM.STARTS'],
  scale: ['BREW_FORM.WAITS_FOR_SCALE', 'BREW_FORM.WAITS'],
  machine: ['BREW_FORM.WAITS_FOR_MACHINE', 'BREW_FORM.WAITS'],
  running: ['LIVE.RECORDING', 'BREW_FORM.RECORDS'],
};

/**
 * Before the brew where the values come from; as long as it is under way what goes on, and the way
 * into its live view; and afterwards when it was made, which can be put right for a stored one. As
 * it is saved what that waits for. Empty where there is nothing to say.
 */
export function headLine(facts: HeadLineFacts, words: SourceWords): HeadLine {
  const { entry, state, isLiveOpen, waitsFor, keptAt } = facts;
  if (waitsFor) {
    return {
      text: words.t(SAVE_WAITS[waitsFor]),
      ...(waitsFor === 'log' && { short: words.t('BREW_SAVE.READS_LOGS') }),
    };
  }
  const doing = DOING[state.phase === 'waiting' ? state.for : state.phase];
  if (doing) {
    return isLiveOpen ? {} : liveLine(doing, state.phase === 'running', words);
  }
  if (entry.stored) {
    return {
      text: whenText(entry.at ?? entry.stored.config.unix_timestamp, words),
      leadsTo: { do: 'open', sheet: 'timeOfDay' },
    };
  }
  if (state.phase === 'done') {
    const madeAt = savedTime(entry, state.shot, facts.fields);
    return madeAt ? { text: whenText(madeAt, words) } : {};
  }
  const line = sourceLine(entry, words, keptAt);
  if (!line.text && !line.without) {
    return {};
  }
  // Without a text nothing was filled in that could be cleared.
  return line.text || facts.hasEarlier
    ? { ...line, leadsTo: { do: 'open', sheet: 'sources' } }
    : line;
}

function liveLine(
  [text, short]: Doing,
  isRecording: boolean,
  { t }: SourceWords,
): HeadLine {
  const live = t('LIVE.OPEN');
  return {
    text: `${t(text)} · ${live}`,
    short: `${t(short)} · ${live}`,
    leadsTo: { do: 'live' },
    ...(isRecording && { isRecording }),
  };
}
