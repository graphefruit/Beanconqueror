import type { BrewState } from '../../../brew-session/brew-session';
import type { BrewEntry } from '../../../stores/brews/brew-entry';
import {
  sourceLine,
  whenText,
  type SourceLine,
  type SourceWords,
} from '../../../stores/brews/brew-entry-source-rules';
import type { Told } from './told';

/** The line below the title of the form. */
export interface HeadLine extends SourceLine {
  /** What a tap on it tells; without it the line leads nowhere. */
  readonly leadsTo?: Told;
  /** The brew is recorded and its live view is closed: its time stands in the line. */
  readonly isRecording?: boolean;
}

export interface HeadLineFacts {
  readonly entry: BrewEntry;
  readonly phase: BrewState['phase'];
  readonly isLiveOpen: boolean;
  /** When the brew was put aside as a draft, in unix seconds. */
  readonly keptAt?: number;
}

/**
 * Where the values come from before the shot, that the brew is recorded in it, and of a stored one
 * when it was made. Empty where there is nothing to say.
 */
export function headLine(
  { entry, phase, isLiveOpen, keptAt }: HeadLineFacts,
  words: SourceWords,
): HeadLine {
  if (phase === 'running' || phase === 'waiting') {
    return isLiveOpen
      ? {}
      : {
          text: words.t('LIVE.RECORDING'),
          leadsTo: { do: 'live' },
          isRecording: true,
        };
  }
  if (entry.stored) {
    return {
      text: whenText(entry.at ?? entry.stored.config.unix_timestamp, words),
      leadsTo: { do: 'open', sheet: 'timeOfDay' },
    };
  }
  if (phase !== 'before') {
    return {};
  }
  const line = sourceLine(entry, words, keptAt);
  return line.text || line.without
    ? { ...line, leadsTo: { do: 'open', sheet: 'sources' } }
    : {};
}
