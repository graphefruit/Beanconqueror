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

export interface HeadLineFacts {
  readonly entry: BrewEntry;
  readonly state: BrewState;
  /** Those that the brew has, see `shownFields()`. */
  readonly fields: readonly BrewFieldKey[];
  readonly isLiveOpen: boolean;
  /** When the brew was put aside as a draft, in unix seconds. */
  readonly keptAt?: number;
}

/**
 * Before the shot where the values come from, in it that the brew is recorded, and afterwards
 * when it was made; that of a stored one can be put right there. Empty where there is nothing to
 * say.
 */
export function headLine(facts: HeadLineFacts, words: SourceWords): HeadLine {
  const { entry, state, isLiveOpen, keptAt } = facts;
  if (state.phase === 'running') {
    return isLiveOpen ? {} : recordingLine(words);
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
  const line = state.phase === 'before' ? sourceLine(entry, words, keptAt) : {};
  return line.text || line.without
    ? { ...line, leadsTo: { do: 'open', sheet: 'sources' } }
    : {};
}

function recordingLine({ t }: SourceWords): HeadLine {
  return {
    text: `${t('LIVE.RECORDING')} · ${t('LIVE.OPEN')}`,
    leadsTo: { do: 'live' },
    isRecording: true,
  };
}
