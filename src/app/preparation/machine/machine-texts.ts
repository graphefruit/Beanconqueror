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
  StopProgram,
  volumeTooSmall,
} from '../../../stores/preparations/stop-weight-rules';

/** Translates a key with its parameters, as TranslateService.instant does. */
export type Translate = (
  key: string,
  params?: Record<string, unknown>,
) => string;

const STATE_KEYS: Record<LagState, string> = {
  learning: 'PREPARATION_MACHINE_LAG_LEARNING',
  settled: 'PREPARATION_MACHINE_LAG_SETTLED',
  unstable: 'PREPARATION_MACHINE_LAG_UNSTABLE',
  fixed: 'PREPARATION_MACHINE_LAG_FIXED',
};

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
  const number = new Intl.NumberFormat(language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: 'exceptZero',
  }).format(grams);
  return `${number}\u00a0g`;
}

const LABEL_KEYS: Record<StopProgram, string> = {
  P1: 'PREPARATION_MACHINE_PROGRAM_P1',
  P2: 'PREPARATION_MACHINE_PROGRAM_P2',
  P3: 'PREPARATION_MACHINE_PROGRAM_P3',
  M: 'PREPARATION_MACHINE_PROGRAM_M',
  single: 'PREPARATION_MACHINE_STOP_WEIGHT',
};

/**
 * Where a learned lag stands, under its short state: the shots it learned
 * from and, while learning, how the last ones hit the target; or that none
 * was stopped by the weight yet.
 */
function originText(summary: LagSummary, translate: Translate): string {
  if (summary.shots === 0) {
    return translate('PREPARATION_MACHINE_LAG_NO_SHOT');
  }
  const from = translate(
    summary.shots === 1
      ? 'PREPARATION_MACHINE_LAG_FROM_ONE'
      : 'PREPARATION_MACHINE_LAG_FROM_OTHER',
    { count: summary.shots },
  );
  if (summary.state !== 'learning') {
    return from;
  }
  const progress = translate(
    summary.recent === 1
      ? 'PREPARATION_MACHINE_LAG_PROGRESS_ONE'
      : 'PREPARATION_MACHINE_LAG_PROGRESS_OTHER',
    { within: summary.recentWithin, count: summary.recent },
  );
  return `${from} · ${progress}`;
}

/** What the page says about a lag, in the language of the app. */
export function lagTexts(
  entry: LagEntry,
  translate: Translate,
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
      state: translate(STATE_KEYS[summary.state]),
    }),
    origin: entry.learned ? originText(summary, translate) : '',
    alt:
      shown > 0
        ? translate(
            shown === 1
              ? 'PREPARATION_MACHINE_LAG_ALT_ONE'
              : 'PREPARATION_MACHINE_LAG_ALT_OTHER',
            {
              count: shown,
              within: summary.within,
              mean: gramsText(summary.mean, language),
            },
          )
        : '',
    hint:
      summary.state === 'unstable'
        ? translate('PREPARATION_MACHINE_LAG_UNSTABLE_HINT')
        : '',
    // Offered only where it changes something (V5 T7 point 2).
    reset: lagDiffers(entry.seconds, entry.reset)
      ? translate('PREPARATION_MACHINE_LAG_RESET', {
          seconds: secondsText(entry.reset, language),
        })
      : '',
  };
}

/** Grams to one decimal with the unit, e.g. "36,0 g". */
export function weightText(grams: number, language: string): string {
  const number = new Intl.NumberFormat(language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(grams);
  return `${number}\u00a0g`;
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
  translate: Translate,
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
            ? [translate(STATE_KEYS[entry.lag.summary.state])]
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
