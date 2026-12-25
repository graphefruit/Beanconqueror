import type {
  BrewAction,
  BrewState,
} from '../../../../brew-session/brew-session';
import type { MeasureSources } from '../../../../brew-session/rules/measure-sources';
import type { AppText } from '../../../../interfaces/i18n/appText';
import { sentenceOf } from '../../../../interfaces/i18n/sentence';
import type { SenderNames } from '../../../../stores/brews/device-line-rules';
import type { CellValue } from '../../../../stores/brews/device-standing-rules';
import type { DeviceWarning } from '../../../../stores/brews/device-warning-rules';
import {
  gramsText,
  liveTargetRatio,
  liveTimeText,
  liveValueName,
  type BrewTarget,
  type LivePlate,
  type LivePlateValue,
} from '../../../../stores/brews/live-view-rules';
import { numberText } from '../../../../stores/core/number-text';
import { ratioNumber } from '../../../../stores/core/ratio-text';
import type { GraphCurve } from '../../graph/graph-curves';
import type { SeriesId } from '../../graph/series-def';
import { figureWidth } from '../readings/figure-width';
import { saidTogether, type ReadingPlace } from '../readings/reading-place';

/** What the plate follows from. All of it changes only a few times in a brew. */
export interface PlateFacts {
  readonly layout: LivePlate;
  readonly sources: MeasureSources;
  readonly state: BrewState;
  readonly offers: ReadonlySet<BrewAction>;
  readonly target: BrewTarget | null;
  /** Grams, see LivePlateFacts. */
  readonly dose: number | undefined;
  readonly names: SenderNames;
  /** The lines of the chart below, none without one. */
  readonly curves: readonly ShownCurve[];
  readonly warnings: readonly DeviceWarning[];
  /** From the settings: the weight at which a waiting brew starts, in grams, */
  readonly startsAt: number;
  /** whether they ask for the key that ignores the scale, */
  readonly canIgnore: boolean;
  /** and for how many digits of the milliseconds, 0 for none. */
  readonly msDigits: number;
}

export type ShownCurve = Pick<GraphCurve, 'key' | 'color' | 'visible'>;

export interface PlateWords {
  readonly t: AppText;
  readonly language: string;
}

/** The value of a device that a number is, or is worked out from. */
const MEASURED: Readonly<Partial<Record<LivePlateValue, CellValue>>> = {
  weight: 'weight',
  flow: 'weight',
  averageFlow: 'weight',
  ratio: 'weight',
  secondWeight: 'secondWeight',
  secondFlow: 'secondWeight',
  pressure: 'pressure',
  temperature: 'temperature',
};

/** The lines of a value; the first of them that is shown stands for it. */
const LINES: Readonly<Partial<Record<LivePlateValue, readonly SeriesId[]>>> = {
  weight: ['weight'],
  flow: ['flowPerSecond', 'realtimeFlow'],
  secondWeight: ['weightSecond'],
  secondFlow: ['realtimeFlowSecond'],
  pressure: ['pressure'],
  temperature: ['temperature'],
};

/** The colour of its line in the chart, undefined where that shows none. */
export function lineColor(
  value: LivePlateValue,
  curves: readonly ShownCurve[],
): string | undefined {
  return (LINES[value] ?? [])
    .map((id) => curves.find(({ key, visible }) => visible && key === id))
    .find((curve) => curve !== undefined)?.color;
}

export function isWeightIgnored(state: BrewState): boolean {
  return state.phase === 'running' && state.weightIgnored;
}

/** A large number, and how wide it can come to be in this brew, in font sizes. */
export interface LargePlace {
  readonly place: ReadingPlace;
  readonly width: number;
}

/** The one or two large numbers, the leading one first. */
export function largePlaces(
  facts: PlateFacts,
  words: PlateWords,
): LargePlace[] {
  const { main, beside } = facts.layout;
  return [main, ...(beside ? [beside] : [])].map((value) => ({
    place:
      value === 'time' ? timePlace(facts, words) : placeOf(value, facts, words),
    width: widestOf(value, facts, words),
  }));
}

/** The smaller values, each with its name or, as the ratio, with where it is to lead. */
export function smallPlaces(
  facts: PlateFacts,
  words: PlateWords,
): ReadingPlace[] {
  const { layout, sources, curves } = facts;
  return layout.cells.map((value) => {
    const place = placeOf(value, facts, words);
    const color = lineColor(value, curves);
    return {
      ...place,
      name: words.t(liveValueName(value, sources).label),
      ...(color && { color }),
      ...(value === 'ratio' && towardsTarget(place, facts, words)),
    };
  });
}

function placeOf(
  value: LivePlateValue,
  facts: PlateFacts,
  { t }: PlateWords,
): ReadingPlace {
  const { sources, state, offers, names } = facts;
  const measured = MEASURED[value];
  const { label, unit, unitSaid } = liveValueName(value, sources);
  const source = value === 'ratio' ? undefined : names[measured];
  const isAway = isMissed(value, facts);
  const isWeighed = measured === 'weight' || measured === 'secondWeight';
  // Before the start the pressure is a key that sets its sensor to zero.
  const isKey =
    value === 'pressure' &&
    state.phase === 'before' &&
    offers.has('zeroPressure');
  return {
    value,
    unit,
    name: '',
    said: {
      before: t(label),
      after: saidTogether(
        isAway ? t('LIVE.NO_VALUE') : unitSaid && t(unitSaid),
        source && t('LIVE.FROM', { source }),
        isKey && t('A11Y.ZERO_PRESSURE'),
      ),
    },
    isAway,
    isQuiet: isWeighed && (isAway || isWeightIgnored(state)),
    ...(isKey && { tap: 'zeroPressure' }),
  };
}

/** Nobody sends it now. What has come of a shot that is over stays all the same. */
function isMissed(
  value: LivePlateValue,
  { sources, state }: PlateFacts,
): boolean {
  const isResult =
    state.phase === 'done' && (value === 'weight' || value === 'ratio');
  return !isResult && sources.away.includes(sources[MEASURED[value]]);
}

function timePlace({ state }: PlateFacts, { t }: PlateWords): ReadingPlace {
  return {
    value: 'time',
    unit: '',
    name: '',
    said: { before: t('BREW_DATA_TIME'), after: '' },
    isAway: false,
    isQuiet: state.phase !== 'running' && state.phase !== 'done',
  };
}

/**
 * The longest number that a large place will hold in this brew, so that it is as wide from
 * the start on. That of the weight is its target, and without one what an espresso or a pour
 * over comes to.
 */
function widestOf(
  value: ReadingPlace['value'],
  { target, sources, msDigits }: PlateFacts,
  { language }: PlateWords,
): number {
  if (value === 'time') {
    const zero = { seconds: 0, milliseconds: 0 };
    return figureWidth(liveTimeText(zero, msDigits, language));
  }
  if (value === 'pressure') {
    return figureWidth({ text: numberText(10, language, { max: 1, min: 1 }) });
  }
  const usual = sources.kind.espresso ? 36 : 250;
  const grams = Math.min(target?.grams ?? usual, 999.9);
  return figureWidth({ text: gramsText(grams, language) });
}

/** "of 1 : 2" in the place of the name, undefined without a target. */
function towardsTarget(
  { said }: ReadingPlace,
  { target, dose }: PlateFacts,
  { t, language }: PlateWords,
): Partial<ReadingPlace> | undefined {
  const number = liveTargetRatio(target, dose, language);
  if (!number) {
    return undefined;
  }
  const ratio = ratioNumber(dose, target.grams, language, { max: 1 });
  const goal = t('LIVE.TARGET_SAID', {
    target: t('VALUE_RATIO_SAID', { ratio }),
  });
  return {
    name: sentenceOf(t, 'LIVE.OF_TARGET', { target: { number, unit: '' } }),
    said: { ...said, before: saidTogether(said.before, goal) },
  };
}
