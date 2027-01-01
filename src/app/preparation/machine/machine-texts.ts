import { AppText } from '../../../interfaces/i18n/appText';
import { Sentence } from '../../../interfaces/i18n/sentence';
import { numberText } from '../../../stores/core/number-text';
import { pluralKey } from '../../../stores/core/plural-key';
import {
  lagDiffers,
  LagState,
  LagSummary,
} from '../../../stores/preparations/lag-rules';
import {
  LagEntry,
  secondsText,
  StopEntry,
} from '../../../stores/preparations/machine-rules';
import {
  StopOff,
  StopProgram,
  volumeTooSmall,
} from '../../../stores/preparations/stop-weight-rules';
import type { NearbyTexts } from '../../equipment/nearby-devices.component';

const STATE_KEYS: Record<LagState, string> = {
  learning: 'PREPARATION_MACHINE_LAG_LEARNING',
  settled: 'PREPARATION_MACHINE_LAG_SETTLED',
  unstable: 'PREPARATION_MACHINE_LAG_UNSTABLE',
  fixed: 'PREPARATION_MACHINE_LAG_FIXED',
};

/** How a lag does, in one word: "settled". */
export function lagStateText(
  { state }: LagSummary,
  translate: AppText,
): string {
  return translate(STATE_KEYS[state]);
}

/** The texts of one lag, for its card or its row. */
export interface LagTexts {
  /** Name of the program, or of the value, e.g. "Program 2". */
  readonly label: string;
  /** The value, e.g. "0.90 s". */
  readonly seconds: string;
  /** "Lag 0.90 s · settled". */
  readonly title: string;
  readonly origin: string;
  readonly alt: string;
  readonly hint: string;
  readonly reset: string;
}

/** Grams with a sign and one decimal, e.g. "+0,1 g". */
function gramsText(grams: number, language: string): string {
  const number = numberText(grams, language, {
    min: 1,
    max: 1,
    sign: 'exceptZero',
  });
  return `${number}\u00a0g`;
}

const LABEL_KEYS: Record<StopProgram, string> = {
  P1: 'PREPARATION_MACHINE_PROGRAM_P1',
  P2: 'PREPARATION_MACHINE_PROGRAM_P2',
  P3: 'PREPARATION_MACHINE_PROGRAM_P3',
  M: 'PREPARATION_MACHINE_PROGRAM_M',
  single: 'PREPARATION_MACHINE_STOP_WEIGHT',
};

/** What a shot does without "Stop at weight", with `program` and `ml` in the text. */
export const STOP_OFF_KEYS: Readonly<Record<StopOff, string>> = {
  hand: 'PREPARATION_MACHINE_STOP_OFF_HAND',
  program: 'PREPARATION_MACHINE_STOP_OFF_PROGRAM',
  volume: 'PREPARATION_MACHINE_STOP_OFF_VOLUME',
  script: 'PREPARATION_MACHINE_STOP_OFF_SCRIPT',
};

/** "Program 1", or "Manual"; a shot that a place has started is stored without one. */
export function shotProgramText(program: string, translate: AppText): string {
  return translate(
    LABEL_KEYS[program as StopProgram] ?? 'SANREMO_BREW.PROGRAM_UNKNOWN',
  );
}

/**
 * Where a learned lag stands, under its short state: the shots it learned
 * from and, while learning, how the last ones hit the target; or that none
 * was stopped by the weight yet.
 */
function originText(
  summary: LagSummary,
  translate: AppText,
  language: string,
): string {
  if (summary.shots === 0) {
    return translate('PREPARATION_MACHINE_LAG_NO_SHOT');
  }
  const from = translate(
    pluralKey('PREPARATION_MACHINE_LAG_FROM', summary.shots, language),
    { count: summary.shots },
  );
  if (summary.state !== 'learning') {
    return from;
  }
  const progress = translate(
    pluralKey('PREPARATION_MACHINE_LAG_PROGRESS', summary.recent, language),
    { within: summary.recentWithin, count: summary.recent },
  );
  return `${from} · ${progress}`;
}

/** What the page says about a lag, in the language of the app. */
export function lagTexts(
  entry: LagEntry,
  translate: AppText,
  language: string,
): LagTexts {
  const { summary } = entry;
  const shown = Math.min(entry.misses.length, 10);
  const seconds = secondsText(entry.seconds, language);
  return {
    label: translate(LABEL_KEYS[entry.key]),
    seconds,
    // The row says the same short state (stopTexts).
    title: translate('PREPARATION_MACHINE_LAG_TITLE', {
      seconds,
      state: lagStateText(summary, translate),
    }),
    origin: entry.learned ? originText(summary, translate, language) : '',
    alt:
      shown > 0
        ? translate(pluralKey('PREPARATION_MACHINE_LAG_ALT', shown, language), {
            count: shown,
            within: summary.within,
            mean: gramsText(summary.mean, language),
          })
        : '',
    hint:
      summary.state === 'unstable'
        ? translate('PREPARATION_MACHINE_LAG_UNSTABLE_HINT')
        : '',
    // Offered only where it changes something.
    reset: lagDiffers(entry.seconds, entry.reset)
      ? translate('PREPARATION_MACHINE_LAG_RESET', {
          seconds: secondsText(entry.reset, language),
        })
      : '',
  };
}

/** Grams to one decimal with the unit, e.g. "36,0 g". */
export function weightText(grams: number, language: string): string {
  return `${numberText(grams, language, { min: 1, max: 1 })}\u00a0g`;
}

/** The texts of a program in a mode, for its row and its sheet. */
export interface StopTexts {
  /** "Program 1", or "Stop at weight" for a machine without programs. */
  readonly label: string;
  /** "36.0 g · Lag 0.90 s · settled", or "off". */
  readonly value: string;
  /** That the programmed volume ends the shot first; '' when it does not. */
  readonly warn: string;
  readonly lag: LagTexts;
}

/**
 * What the page says about one program: the weight it stops at with its lag
 * and, when learned, how the lag is doing, or that the programmed `volume`
 * (ml) ends the shot first; only "off" when it does not stop.
 */
export function stopTexts(
  entry: StopEntry,
  translate: AppText,
  language: string,
  volume?: number,
): StopTexts {
  const lag = lagTexts(entry.lag, translate, language);
  const parts =
    entry.weight > 0
      ? [
          weightText(entry.weight, language),
          translate('PREPARATION_MACHINE_LAG_SHORT', { seconds: lag.seconds }),
          ...(entry.lag.learned
            ? [lagStateText(entry.lag.summary, translate)]
            : []),
        ]
      : [translate('PREPARATION_MACHINE_STOP_OFF')];
  return {
    label: translate(LABEL_KEYS[entry.program]),
    value: parts.join(' · '),
    warn:
      entry.weight > 0 && volumeTooSmall(volume, entry.weight)
        ? translate('PREPARATION_MACHINE_STOP_VOLUME_SMALL_SHORT')
        : '',
    lag,
  };
}

/** No value, or none yet. */
export const NO_VALUE = '–';

/** What the machine reports now as a figure with its unit. */
export function figureOf(
  value: number | undefined,
  unit: string,
  language: string,
  decimals = 0,
): Sentence {
  return value === undefined
    ? NO_VALUE
    : [
        {
          number: numberText(value, language, { min: decimals, max: decimals }),
          unit,
        },
      ];
}

/** The words for the search for a machine over Bluetooth. */
export const MACHINE_NEARBY_TEXTS: NearbyTexts = {
  searchHint: 'MACHINE_CONNECT.SEARCH_HINT',
  severalHint: 'MACHINE_CONNECT.SEVERAL_HINT',
  nothingTitle: 'PREPARATION_MACHINE_ERROR_NOTHING_TITLE',
  nothingItems: [
    'PREPARATION_MACHINE_ERROR_NOTHING_ON',
    'PREPARATION_MACHINE_ERROR_NOTHING_NEAR',
    'PREPARATION_MACHINE_ERROR_NOTHING_OTHER_APP',
  ],
  connecting: 'MACHINE_CONNECT.CONNECTING',
  connectingAside: 'MACHINE_CONNECT.READS_ONLY',
  failed: {
    title: 'MACHINE_CONNECT.FAILED_TITLE',
    text: 'MACHINE_CONNECT.FAILED_TEXT',
  },
  silent: {
    title: 'MACHINE_CONNECT.SILENT_TITLE',
    text: 'MACHINE_CONNECT.SILENT_TEXT',
  },
  other: 'MACHINE_CONNECT.OTHER',
  found: (count, language) =>
    pluralKey('PREPARATION_MACHINE_FOUND', count, language),
};
