import moment from 'moment';

import type { AppText } from '../../../interfaces/i18n/appText';
import type {
  LastHit,
  ProgramCell,
  ShotRow,
} from '../../../stores/baristamode/barista-view-rules';
import { sanremoShotKey } from '../../../stores/brews/sanremo-brew-rules';
import { clockText } from '../../../stores/core/clock-text';
import { NO_VALUE, numberText } from '../../../stores/core/number-text';
import { pluralKey } from '../../../stores/core/plural-key';
import {
  dayText,
  durationText,
  timeText,
} from '../../../stores/core/value-text';
import { spokenName } from '../../../stores/preparations/preparation-card-rules';
import type { StopProgram } from '../../../stores/preparations/stop-weight-rules';
import {
  lagStateText,
  stopTexts,
} from '../../preparation/machine/machine-texts';

/** The words of the page of the barista mode for its programs and shots, as pure functions. */

export interface BaristaWords {
  readonly t: AppText;
  readonly language: string;
}

/** A last shot that is not of today has its date. */
export interface ProgramWords extends BaristaWords {
  /** The start of the day in milliseconds, as AppClock says it. */
  readonly today: number;
}

/** What the key of a program shows, and what a screen reader says of it. */
export interface ProgramTexts {
  /** "P1". */
  readonly name: string;
  /** "36.0" grams; undefined for a program that stops at no weight. */
  readonly target?: string;
  /** "last" or the day of it, and "+0.4": how the last shot hit the target it had. */
  readonly last?: { readonly when: string; readonly miss: string };
  /** "Manual": what a program is called that has nothing else to say. */
  readonly called?: string;
  /** "0.80 s", and in its place how the lag does until it has settled. */
  readonly lag?: { readonly text: string; readonly isSettled: boolean };
  readonly said: string;
}

/** What the row of a shot shows, and what a screen reader says of it. */
export interface ShotTexts {
  /** "08:12". */
  readonly time: string;
  /** "P1". */
  readonly program: string;
  /** "36.4" grams; undefined where nobody has weighed the shot. */
  readonly grams?: string;
  /** "+0.4" grams beside the target; undefined without a target or a weight. */
  readonly miss?: string;
  /** "0:29". */
  readonly duration: string;
  readonly said: string;
}

const ONE_DECIMAL = { min: 1, max: 1 } as const;

function gramsSaid(grams: number, { t, language }: BaristaWords): string {
  return t(pluralKey('STATISTIC_QTY_GRAMS', grams, language), {
    count: numberText(grams, language, ONE_DECIMAL),
  });
}

/** With the sign as wide as a plus, so the digits of a list stand below each other. */
function missText(miss: number, { language }: BaristaWords): string {
  const sign = 'exceptZero';
  return numberText(miss, language, { ...ONE_DECIMAL, sign }).replace(
    '-',
    '\u2212',
  );
}

function missSaid(miss: number, words: BaristaWords): string {
  // What is shown as 0.0 is said as such.
  if (Math.abs(miss) < 0.05) {
    return words.t('BARISTA_LIVE.MISS_NONE');
  }
  return words.t(
    miss > 0 ? 'BARISTA_LIVE.MISS_OVER' : 'BARISTA_LIVE.MISS_UNDER',
    { grams: gramsSaid(Math.abs(miss), words) },
  );
}

/** What a last shot shows, with what is said of it. */
function lastTexts({ miss, at, isOfToday }: LastHit, words: ProgramWords) {
  const { t, today } = words;
  const shown = missText(miss, words);
  const said = missSaid(miss, words);
  if (isOfToday) {
    return {
      last: { when: t('BARISTA_LIVE.LAST'), miss: shown },
      said: t('BARISTA_LIVE.LAST_SAID', { miss: said }),
    };
  }
  const formats = {
    date: t('PREPARATION_LIST_DATE'),
    withYear: t('PREPARATION_LIST_DATE_YEAR'),
  };
  const day = dayText(at, formats, moment(today));
  return {
    last: { when: day.shown, miss: shown },
    said: t('BARISTA_LIVE.LAST_SAID_ON', { day: day.spoken, miss: said }),
  };
}

/** @param weighs a scale weighs the shots, so the app stops at the target and learns the lag */
export function programTexts(
  { stop, lastHit }: ProgramCell,
  weighs: boolean,
  words: ProgramWords,
): ProgramTexts {
  const { t, language } = words;
  const { program: name, weight, lag } = stop;
  const { label, lag: lagTexts } = stopTexts(stop, t, language);
  if (weight === 0) {
    const off = t('A11Y.STEPPER_OFF_SAID', {
      name: t('PREPARATION_MACHINE_STOP_AT_WEIGHT'),
    });
    return { name, called: label, said: spokenName([name, label, off]) };
  }
  const target = numberText(weight, language, ONE_DECIMAL);
  const grams = gramsSaid(weight, words);
  if (!weighs) {
    const said = t('BARISTA_LIVE.TARGET', { grams });
    return { name, target, said: spokenName([name, label, said]) };
  }
  const { last, said: lastSaid } = lastHit
    ? lastTexts(lastHit, words)
    : { last: undefined, said: undefined };
  const state = lagStateText(lag.summary, t);
  const isSettled = lag.summary.state === 'settled';
  const seconds = t(pluralKey('STATISTIC_QTY_SECONDS', lag.seconds, language), {
    count: numberText(lag.seconds, language, { min: 2, max: 2 }),
  });
  return {
    name,
    target,
    ...(last && { last }),
    lag: { text: isSettled ? lagTexts.seconds : state, isSettled },
    said: spokenName([
      name,
      label,
      t('BARISTA_LIVE.STOPS_AT', { grams }),
      lastSaid,
      t('PREPARATION_MACHINE_LAG_SHORT', { seconds }),
      state,
    ]),
  };
}

export function shotTexts(row: ShotRow, words: BaristaWords): ShotTexts {
  const { t, language } = words;
  const { at, program, grams, miss, seconds } = row;
  const time = timeText(at, language);
  return {
    time,
    program: program || NO_VALUE,
    ...(grams !== undefined && {
      grams: numberText(grams, language, ONE_DECIMAL),
    }),
    ...(miss !== undefined && { miss: missText(miss, words) }),
    duration: clockText(seconds),
    said: spokenName([
      time,
      t(sanremoShotKey(program as StopProgram)),
      grams === undefined
        ? t('BARISTA_LIVE.NO_WEIGHT')
        : gramsSaid(grams, words),
      miss === undefined ? undefined : missSaid(miss, words),
      durationText(seconds, 0, 0, language, t)?.spoken,
      t('SHOW_GRAPH'),
    ]),
  };
}
