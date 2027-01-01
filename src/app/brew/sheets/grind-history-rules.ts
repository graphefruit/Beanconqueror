import {
  sentenceOf,
  sentenceText,
  type Sentence,
  type SentencePart,
} from '../../../interfaces/i18n/sentence';
import {
  whenSentence,
  whenText,
  type SourceWords,
} from '../../../stores/brews/brew-entry-source-rules';
import type { FieldWords } from '../../../stores/brews/field-view';
import { grindUnitOf, saidUnit } from '../../../stores/brews/field-view-rules';
import type { GroundBrew } from '../../../stores/brews/grind-step-rules';
import { languageTag } from '../../../stores/core/number-text';
import {
  amountValue,
  durationText,
  ratingText,
} from '../../../stores/core/value-text';
import {
  sameGrind,
  shownGrind,
  writtenGrind,
} from '../../../stores/mills/grind-scale';
import {
  ratingDisplay,
  type RatingBounds,
} from '../../../stores/settings/settings-view-rules';
import { saidGrind } from '../brew-form/plate/grind-view-rules';

/** One brew: its grind size, and what came of it. */
export interface GroundRow {
  /** Which brew it is. */
  readonly brew: string;
  /** Its grind size as it is stored, for the brew that takes it. */
  readonly stored: string;
  /** A number with its unit, or a sentence. */
  readonly grind: Sentence;
  readonly isInWords: boolean;
  /** "36.4 g in 0:28", or as much of that as is known. */
  readonly result?: Sentence;
  /** "Today, 07:42 · set" */
  readonly when: Sentence;
  /** `stars` only where the user rates with stars. */
  readonly rating?: { readonly text: string; readonly stars?: number };
  readonly isBest: boolean;
  /** That grind size is the one of the brew now. */
  readonly isSet: boolean;
  /** What a tap does, and all of the above, as a screen reader says it. */
  readonly name: string;
}

/** What the bean was ground at with other burrs of the grinder: only to read. */
export interface OtherBurrs {
  readonly burr: string;
  readonly name: string;
  /** "installed", or ''. */
  readonly note: string;
  readonly rows: readonly GroundRow[];
  /** "Use Nitro Blade"; left out where nothing can be chosen now. */
  readonly take?: string;
}

export interface GrindHistoryView {
  /** Bean, grinder, burrs and method that all of the brews have in common. */
  readonly of: readonly string[];
  /** The newest first. */
  readonly brews: readonly GroundBrew[];
  /** Writes one of them; a bean can have thousands, of which only a few are ever drawn. */
  readonly rowOf: (brew: GroundBrew) => GroundRow;
  /** The burrs of the brew, only where the grinder was used with others as well. */
  readonly burrs?: { readonly name: string; readonly note: string };
  readonly others: readonly OtherBurrs[];
  /** Where the grind size that is set comes from, if from another bean. */
  readonly from?: Sentence;
}

/** Burrs of the grinder with their brews. */
export interface GroundBurrs {
  readonly burr: string;
  readonly name: string;
  readonly isInstalled: boolean;
  /** They can be chosen for the brew. */
  readonly isFree: boolean;
  readonly brews: readonly GroundBrew[];
}

/** What the sheet follows from. */
export interface GrindHistoryFacts {
  /** The names of what the brew is made with; '' for what is not chosen. */
  readonly names: readonly string[];
  readonly brews: readonly GroundBrew[];
  /** The burrs that these were ground with, and the others; left out where there is no choice. */
  readonly burrs?: Pick<GroundBurrs, 'name' | 'isInstalled'>;
  readonly others?: readonly GroundBurrs[];
  /** The grind size of the brew now; '' for none, or for one of another grinder. */
  readonly set: string;
  /** The brew with another bean that it was taken from. */
  readonly takenFrom?: { readonly bean: string; readonly at: number };
}

/** All texts of it are written with. */
export interface HistoryWords {
  readonly field: FieldWords;
  readonly day: SourceWords;
  readonly rating: RatingBounds;
}

/** What one part of a row shows and says. */
interface Part<T> {
  readonly shown: T;
  readonly said: string;
}

function grindOf(stored: string, words: FieldWords): Sentence {
  const shown = shownGrind(stored, words.grindScale, words.language);
  const written = writtenGrind(shown);
  return written
    ? [
        {
          number: written.number,
          unit: grindUnitOf(stored, words) ?? written.unit.trim(),
        },
      ]
    : shown;
}

function resultOf(
  { amount, unit, seconds, milliseconds }: GroundBrew,
  { t, language, msDigits }: FieldWords,
): Part<Sentence> | undefined {
  const weight = amountValue(amount, unit, language)?.figure;
  const time = durationText(seconds, milliseconds, msDigits, language, t);
  const saidWeight = weight && `${weight.number} ${saidUnit(unit, t)}`;
  if (weight && time) {
    const key = 'BREW_GRIND_HISTORY.RESULT';
    return {
      shown: sentenceOf(t, key, { amount: weight, time: time.figure }),
      said: t(key, { amount: saidWeight, time: time.spoken }),
    };
  }
  const only = weight ?? time?.figure;
  return only && { shown: [only], said: saidWeight ?? time.spoken };
}

function ratingOf(
  rating: number,
  { max, step }: RatingBounds,
  { t, language }: FieldWords,
): Part<GroundRow['rating']> | undefined {
  const { empty, stars, text } = ratingDisplay(rating, max, step, language);
  const { spoken } = ratingText(rating, max, step, language, t);
  return empty
    ? undefined
    : {
        shown: { text, ...(stars && { stars: rating }) },
        said: `${t('BREW_DATA_RATING')} ${spoken}`,
      };
}

function partsOf(sentence: Sentence): readonly SentencePart[] {
  return typeof sentence === 'string' ? [sentence] : sentence;
}

/** A day leads its line, so it begins as a sentence does. */
function begun(sentence: Sentence, language: string): readonly SentencePart[] {
  const [first, ...rest] = partsOf(sentence);
  if (typeof first !== 'string') {
    return [first, ...rest];
  }
  const capital = first.charAt(0).toLocaleUpperCase(languageTag(language));
  return [capital + first.slice(1), ...rest];
}

/** Where the day stands in the sentence on the origin, until its own parts take that place. */
const WHEN: SentencePart = { strong: '' };

function originOf(
  set: string,
  { bean, at }: GrindHistoryFacts['takenFrom'],
  { field, day }: HistoryWords,
): Sentence {
  const grind = sentenceText(grindOf(set, field));
  const parts = { grind, bean, when: WHEN };
  return partsOf(sentenceOf(field.t, 'BREW_GRIND_HISTORY.FROM', parts)).flatMap(
    (part) => (part === WHEN ? partsOf(whenSentence(at, day)) : [part]),
  );
}

/** `isTaken` by a tap; one that is only to read says no more than what it is. */
function groundRow(
  brew: GroundBrew,
  set: string,
  words: HistoryWords,
  isTaken = true,
): GroundRow {
  const { field, day } = words;
  const { t } = field;
  const grind = grindOf(brew.grind, field);
  const said = saidGrind(brew.grind, field);
  const isSet = set !== '' && sameGrind(brew.grind, set, field.grindScale);
  const result = resultOf(brew, field);
  const rating = ratingOf(brew.rating, words.rating, field);
  const setText = isSet ? t('BREW_GRIND_HISTORY.SET') : '';
  return {
    brew: brew.brew,
    stored: brew.grind,
    grind,
    isInWords: typeof grind === 'string',
    ...(result && { result: result.shown }),
    when: [
      ...begun(whenSentence(brew.at, day), day.language),
      ...(isSet ? [` · ${setText}`] : []),
    ],
    ...(rating && { rating: rating.shown }),
    isBest: brew.best,
    isSet,
    name: [
      isTaken
        ? t('BREW_GRIND.TAKE', { grind: said })
        : `${t('BREW_DATA_GRIND_SIZE')} ${said}`,
      result?.said,
      rating?.said,
      whenText(brew.at, day),
      brew.best ? t('POPOVER_BEST_BREW') : '',
      setText,
    ]
      .filter(Boolean)
      .join(', '),
  };
}

/** So many of other burrs are shown: who wants to see all of them takes those burrs. */
const OF_OTHERS = 5;

export function grindHistoryView(
  { names, brews, burrs, others = [], set, takenFrom }: GrindHistoryFacts,
  words: HistoryWords,
): GrindHistoryView {
  const { t } = words.field;
  const used = others.filter((other) => other.brews.length > 0);
  const hasGroups = burrs !== undefined && used.length > 0;
  const installed = (isInstalled: boolean) =>
    isInstalled ? t('MILL_BURR_INSTALLED') : '';
  return {
    // Each group has the name of its burrs.
    of: names.filter((name) => name && !(hasGroups && name === burrs.name)),
    brews,
    rowOf: (brew) => groundRow(brew, set, words),
    ...(hasGroups && {
      burrs: {
        name: burrs.name,
        note: [t('BREW_GRIND_HISTORY.CHOSEN'), installed(burrs.isInstalled)]
          .filter(Boolean)
          .join(', '),
      },
    }),
    others: used.map(({ burr, name, isInstalled, isFree, brews: ground }) => ({
      burr,
      name,
      note: installed(isInstalled),
      rows: ground
        .slice(0, OF_OTHERS)
        .map((brew) => groundRow(brew, '', words, false)),
      ...(isFree && {
        take: t('BREW_GRIND_HISTORY.TAKE_BURRS', { burr: name }),
      }),
    })),
    ...(takenFrom && set && { from: originOf(set, takenFrom, words) }),
  };
}
