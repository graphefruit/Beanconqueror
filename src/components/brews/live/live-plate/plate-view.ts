import type { BrewAction } from '../../../../brew-session/brew-session';
import {
  sentenceOf,
  type Sentence,
} from '../../../../interfaces/i18n/sentence';
import type { DeviceWarning } from '../../../../stores/brews/device-warning-rules';
import {
  liveTargetText,
  liveValueName,
  type LiveBar,
} from '../../../../stores/brews/live-view-rules';
import { numberText } from '../../../../stores/core/number-text';
import type { ReadingPlace } from '../readings/reading-place';
import {
  isWeightIgnored,
  largePlaces,
  lineColor,
  smallPlaces,
  type PlateFacts,
  type PlateWords,
} from './plate-places';

/** What stands on the plate of a brew besides the numbers themselves. */
export interface PlateView {
  /** The one or two large numbers, the leading one first. */
  readonly large: readonly ReadingPlace[];
  /**
   * What leads: a weight of two or of three digits, the time, or that alone, as nothing
   * measures the brew.
   */
  readonly leads: 'tens' | 'hundreds' | 'timed' | 'clock';
  /** What stands below the weight, undefined where nobody weighs. */
  readonly way?: WayView;
  readonly small: readonly ReadingPlace[];
  /** In the place of the small values. */
  readonly waits?: PlateNote;
  /** But for one that stands in the place of the bar. */
  readonly warnings: readonly DeviceWarning[];
}

/** The way of the weight to its target. */
export interface WayView {
  readonly bar: Exclude<LiveBar, 'lost'>;
  /** "Weight", or "Water" where there are two weights, and the colour of its line. */
  readonly name: string;
  readonly color?: string;
  /** "of 36 g", or that the weight is ignored. */
  readonly target?: WayTarget;
  readonly isIgnored: boolean;
  readonly key?: IgnoreKey;
  /** The scale is gone or silent: this lies over all the others, which stay as they are. */
  readonly lost?: DeviceWarning;
}

/** Where the way ends. */
export interface WayTarget {
  readonly text: Sentence;
  /** Whole, as it is read out apart from the weight: "target 36 grams", "weight ignored". */
  readonly said: string;
}

/** The key beside the weight, for a scale that is to be ignored for a while. */
export interface IgnoreKey {
  readonly action: Extract<BrewAction, 'ignoreWeight' | 'countWeight'>;
  readonly text: string;
  readonly said: string;
  readonly icon: string;
}

/** What is said in two sentences: what it is, and what that means. */
export interface PlateNote {
  readonly text: string;
  readonly more: string;
}

export function plateView(facts: PlateFacts, words: PlateWords): PlateView {
  const { layout, warnings } = facts;
  const large = largePlaces(facts, words);
  const small = smallPlaces(facts, words);
  const way = layout.main === 'weight' ? wayOf(facts, words) : undefined;
  return {
    large,
    leads: leadsOf(large, small.length),
    way,
    small,
    waits: waitNote(facts, words),
    warnings: warnings.filter((warning) => warning !== way?.lost),
  };
}

function leadsOf(
  [first, ...others]: readonly ReadingPlace[],
  smaller: number,
): PlateView['leads'] {
  if (first.value === 'weight') {
    return first.width > 2 ? 'hundreds' : 'tens';
  }
  return others.length + smaller > 0 ? 'timed' : 'clock';
}

function wayOf(facts: PlateFacts, words: PlateWords): WayView {
  const { layout, sources, state, target, curves, warnings } = facts;
  const { t } = words;
  const isIgnored = isWeightIgnored(state);
  const way = {
    name: t(liveValueName('weight', sources).label),
    color: lineColor('weight', curves),
    target: isIgnored
      ? { text: t('LIVE.IGNORED'), said: t('BREW_DEVICE.WEIGHT_IGNORED') }
      : targetOf(facts, words),
    isIgnored,
    key: ignoreKey(facts, words),
  };
  return layout.bar === 'lost'
    ? {
        ...way,
        bar: target ? 'fills' : 'none',
        lost: warnings.find(({ devices }) => devices.includes(sources.weight)),
      }
    : { ...way, bar: layout.bar };
}

function targetOf(
  { target, sources }: PlateFacts,
  { t, language }: PlateWords,
): WayTarget | undefined {
  if (!target) {
    return undefined;
  }
  const number = liveTargetText(target, sources.kind, language);
  const grams = t('DEVICES.LIVE.WEIGHT_SPOKEN', { weight: number });
  return {
    text: sentenceOf(t, 'LIVE.OF_TARGET', { target: { number, unit: 'g' } }),
    said: t('LIVE.TARGET_SAID', { target: grams }),
  };
}

function ignoreKey(
  { offers, canIgnore }: PlateFacts,
  { t }: PlateWords,
): IgnoreKey | undefined {
  // Whoever ignores the scale has to find the way back, whatever the settings say by then.
  if (offers.has('countWeight')) {
    return {
      action: 'countWeight',
      text: t('LIVE.COUNT_AGAIN'),
      said: t('LIVE.COUNT_AGAIN_SAID'),
      icon: 'beanconqueror-nodo-kitchen-scale-play',
    };
  }
  return canIgnore && offers.has('ignoreWeight')
    ? {
        action: 'ignoreWeight',
        text: t('LIVE.IGNORE'),
        said: t('A11Y.IGNORE_SCALE_WEIGHT'),
        icon: 'beanconqueror-nodo-kitchen-scale-pause',
      }
    : undefined;
}

/** What the brew waits for, undefined where it does not. */
function waitNote(
  { state, startsAt }: PlateFacts,
  { t, language }: PlateWords,
): PlateNote | undefined {
  if (state.phase !== 'waiting') {
    return undefined;
  }
  if (state.for === 'machine') {
    return {
      text: t('LIVE.WAITS_FOR_MACHINE'),
      more: t('LIVE.WAITS_FOR_MACHINE_MORE'),
    };
  }
  const weight = numberText(startsAt, language, { max: 1, min: 1 });
  return {
    text: t('LIVE.WAITS_FOR_WEIGHT', { weight }),
    more: t('LIVE.WAITS_FOR_WEIGHT_MORE'),
  };
}
