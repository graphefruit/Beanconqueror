import { PreparationDeviceType } from '../../../classes/preparationDevice';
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
  stopOffKind,
  StopProgram,
  StopStart,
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
  /** "0.90 s · settled". */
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
    pluralKey('MACHINE_STOP.BARISTA_LEARNED_FROM', summary.shots, language),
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
    title: `${seconds} · ${lagStateText(summary, translate)}`,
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
    reset:
      entry.learned && lagDiffers(entry.seconds, entry.reset)
        ? translate('MACHINE_STOP.BARISTA_RESET', {
            seconds: secondsText(entry.reset, language),
          })
        : '',
  };
}

/** What the page knows beside a program that says more about it. */
export interface StopSurroundings {
  /** What a Sanremo program is set to at the machine, in ml. */
  readonly volume?: number;
  readonly type?: PreparationDeviceType;
  /** What new brews start from. */
  readonly start?: StopStart;
}

/** The texts of a program in a mode, for its row and its sheet. */
export interface StopTexts {
  /** "Program 1", or "Weight" for a machine without programs. */
  readonly label: string;
  /** Short, for a row below the heading of its mode: "P1", "Manual". */
  readonly name: string;
  /** "36 g · 0.90 s", or "off". */
  readonly value: Sentence;
  /** Where that comes from, or what a shot does without the stop. */
  readonly hint: string;
  /** The row for a screen reader, with its mode: both have the same programs. */
  readonly said: string;
  /** That the programmed volume ends the shot first; '' when it does not. */
  readonly warn: string;
  readonly lag: LagTexts;
}

const ROW_SAID = {
  barista: {
    on: 'MACHINE_STOP.BARISTA_ROW_SCREEN_READER',
    small: 'MACHINE_STOP.BARISTA_ROW_SMALL_VOLUME_SCREEN_READER',
    off: 'MACHINE_STOP.BARISTA_ROW_OFF_SCREEN_READER',
  },
  brew: {
    on: 'MACHINE_STOP.BREW_ROW_SCREEN_READER',
    small: 'MACHINE_STOP.BREW_ROW_SMALL_VOLUME_SCREEN_READER',
    off: 'MACHINE_STOP.BREW_ROW_OFF_SCREEN_READER',
  },
} as const;

function nameOf(program: StopProgram, translate: AppText): string {
  switch (program) {
    case 'single':
      return translate('MACHINE_STOP.TITLE');
    case 'M':
      return translate(LABEL_KEYS.M);
    default:
      return program;
  }
}

/** Where weight and lag of a program that stops come from. */
function originOf(
  { lag }: StopEntry,
  start: StopStart | undefined,
  translate: AppText,
  language: string,
): string {
  if (!lag.learned) {
    return translate(
      start === 'fixed'
        ? 'MACHINE_STOP.ROW_FIXED'
        : 'MACHINE_STOP.ROW_FALLBACK',
    );
  }
  const { shots } = lag.summary;
  return shots === 0
    ? translate('MACHINE_STOP.BARISTA_NOT_YET')
    : `${lagStateText(lag.summary, translate)} · ${translate(
        pluralKey('PREPARATION_MACHINE_LAG_FROM', shots, language),
        { count: shots },
      )}`;
}

/** The same as `STOP_OFF_KEYS` in a row, which says its program and "off" already. */
const ROW_OFF_KEYS: Readonly<Record<StopOff, string>> = {
  hand: 'MACHINE_STOP.RUNS_UNTIL_STOPPED',
  program: 'MACHINE_STOP.RUNS_THROUGH',
  volume: 'MACHINE_STOP.RUNS_THROUGH_TO_VOLUME',
  script: 'MACHINE_STOP.RUNS_SCRIPT',
};

/** What a shot does without the stop. */
function withoutStop(
  { program }: StopEntry,
  { type, volume }: StopSurroundings,
  translate: AppText,
): string {
  const kind = stopOffKind(type, program, volume);
  return translate(
    ROW_OFF_KEYS[kind],
    kind === 'volume' ? { volumeMillilitres: volume } : undefined,
  );
}

/**
 * What the page says about one program: the weight it stops at with its lag, where both come
 * from, or that the programmed volume ends the shot first; only "off" when it does not stop.
 */
export function stopTexts(
  entry: StopEntry,
  translate: AppText,
  language: string,
  surroundings: StopSurroundings = {},
): StopTexts {
  const lag = lagTexts(entry.lag, translate, language);
  const name = nameOf(entry.program, translate);
  const isOn = entry.weight > 0;
  const isSmall = isOn && volumeTooSmall(surroundings.volume, entry.weight);
  const grams = numberText(entry.weight, language, { max: 1 });
  const seconds = numberText(entry.lag.seconds, language, { min: 2, max: 2 });
  const hint = isOn
    ? originOf(entry, surroundings.start, translate, language)
    : withoutStop(entry, surroundings, translate);
  return {
    label: translate(LABEL_KEYS[entry.program]),
    name,
    value: isOn
      ? [{ number: grams, unit: 'g' }, ' · ', { number: seconds, unit: 's' }]
      : translate('PREPARATION_MACHINE_STOP_OFF'),
    hint,
    said: translate(
      ROW_SAID[entry.mode][isSmall ? 'small' : isOn ? 'on' : 'off'],
      {
        programName: name,
        stopGrams: grams,
        lagSeconds: seconds,
        valueOrigin: hint.replaceAll(' · ', ', '),
      },
    ),
    warn: isSmall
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
