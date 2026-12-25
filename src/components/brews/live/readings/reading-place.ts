import type { Sentence } from '../../../../interfaces/i18n/sentence';
import type {
  LivePlateValue,
  LiveValueFacts,
} from '../../../../stores/brews/live-view-rules';

/**
 * What stands around a number that changes many times a second, as plain data. The number is
 * no part of it: that goes straight into the page, see ReadingComponent.
 */
export interface ReadingPlace {
  /** Whose number it is. The time of a brew comes from its clock and not with a reading. */
  readonly value: LivePlateValue | 'time';
  /** '' for none. */
  readonly unit: string;
  /**
   * How wide the longest number is that comes there as a rule, in font sizes. The place is as
   * wide from the start on.
   */
  readonly width: number;
  /** Below the number: what it is, which device sends it, or where it is to lead; '' for none. */
  readonly name: Sentence;
  /** How that device stands. Only a place that stands alone has room for it. */
  readonly state?: string;
  /** Of its line in the chart, which has no names of its own. */
  readonly color?: string;
  /** What a screen reader says with the number: "Weight", 31.7, "grams", "from Bookoo Themis". */
  readonly said: {
    readonly before: string;
    /** Left out while there is no number. */
    readonly unit: string;
    readonly after: string;
  };
  /** Nobody sends it now: a dash stands there, never the last number. */
  readonly isAway: boolean;
  /** Its number says nothing of this moment, as the weight is ignored or gone. */
  readonly isQuiet: boolean;
  /** What a tap on it is for; without it the place is only to read. */
  readonly tap?: 'devices' | 'zeroPressure';
}

/** What the numbers follow from besides the readings. */
export type ReadingFacts = Omit<LiveValueFacts, 'language'>;

/** What is written into the page for a number at one moment. */
export interface FigureText {
  readonly text: string;
  /** Smaller behind it, as the milliseconds of a time. */
  readonly rest?: string;
  /** In the place of number and unit, where a screen reader cannot say them as they stand there. */
  readonly said?: string;
}

/** What a screen reader says one after the other; what is empty is left out. */
export function saidTogether(
  ...parts: readonly (string | false | undefined)[]
): string {
  return parts.filter((part) => !!part).join(', ');
}
