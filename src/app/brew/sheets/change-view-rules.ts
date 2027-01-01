import type { AppText } from '../../../interfaces/i18n/appText';
import {
  joinedSentence,
  sentenceOf,
  sentenceText,
  type Sentence,
} from '../../../interfaces/i18n/sentence';
import { titleText } from '../../../stores/brews/brew-bean-names';
import { beanPartsOfBrew } from '../../../stores/brews/brew-bean-rules';
import {
  whenSentence,
  type SourceWords,
} from '../../../stores/brews/brew-entry-source-rules';
import { boxLabel } from '../../../stores/brews/brew-field-rules';
import { BREW_FIELDS, type BrewField } from '../../../stores/brews/brew-fields';
import type { GrindField } from '../../../stores/brews/brew-prefill-index';
import {
  changeOrigins,
  type ChangeOrigin,
  type OriginSources,
} from '../../../stores/brews/change-origin-rules';
import {
  seenChange,
  type ChangedOf,
  type ChangedValue,
  type ChangeFacts,
  type KeptValue,
  type ReadAs,
  type SeenChange,
} from '../../../stores/brews/changed-value-rules';
import {
  chosenKind,
  type ChosenKind,
} from '../../../stores/brews/chosen-kind-rules';
import { isGrindInWords } from '../../../stores/brews/grind-step-rules';
import { listText } from '../../../stores/core/list-text';
import { NO_VALUE } from '../../../stores/core/number-text';
import { shownBurrName } from '../../../stores/mills/burr-rules';
import { changedView, type ChangedView } from '../brew-form/cards/changed-view';
import { changeTiles, type TileSources } from './change-tiles';
import type { ChangedRow, ChangeView, KeptRow } from './change-view';

/**
 * What the last choice in a brew has changed, in the words of its sheet and of the line that
 * stays in the form, as a pure function.
 */

export type ChangeViewSources = TileSources & OriginSources;

export interface ToldChange {
  readonly view: ChangeView;
  readonly line: ChangedView;
  /** Its sheet opens by itself. */
  readonly isNews: boolean;
}

/** What the names in the sentence of the sources go by. */
interface MadeWith {
  /** The name of the method that the brew has now. */
  readonly method: string;
  /** Its grinder has several burrs, so what was ground with it goes by them. */
  readonly hasBurrs: boolean;
  /** The name of its bean where the sheet shows another one, which has gone. */
  readonly bean?: string;
}

const TITLES: Readonly<Record<ChosenKind, string>> = {
  bean: 'BREW_CHANGE.BEAN',
  beanGone: 'BREW_CHANGE.BEAN_GONE',
  method: 'BREW_CHANGE.METHOD',
  mill: 'BREW_CHANGE.GRINDER',
  burrs: 'BREW_CHANGE.BURRS',
  source: 'BREW_CHANGE.SOURCE',
};

/** As the page of the machine calls what a new brew begins with. */
const STARTS = {
  fixed: 'PREPARATION_MACHINE_STOP_START_FIXED',
  bean: 'PREPARATION_MACHINE_STOP_START_BEAN',
  last: 'PREPARATION_MACHINE_STOP_START_LAST',
} as const;

function originText(
  origin: ChangeOrigin,
  { method, hasBurrs, bean }: MadeWith,
  words: SourceWords,
): Sentence {
  const { t, language } = words;
  const namesOf = (fields: readonly GrindField[]) =>
    listText(
      fields.map((field) => t(boxLabel(field))),
      language,
    );
  switch (origin.by) {
    case 'brew': {
      const like = origin.isOffered
        ? 'BREW_CHANGE.OFFERED_LIKE'
        : 'BREW_SOURCE.FILLED_LIKE';
      return sentenceOf(t, like, { when: whenSentence(origin.at, words) });
    }
    case 'bean': {
      const last = bean ? 'LAST_WITH_NAMED_BEAN' : 'LAST_WITH_BEAN';
      return t(`BREW_CHANGE.${last}`, { names: namesOf(origin.fields), bean });
    }
    case 'mill': {
      const last = hasBurrs ? 'LAST_WITH_BURRS' : 'LAST_WITH_GRINDER';
      return t(`BREW_CHANGE.${last}`, { names: namesOf(origin.fields) });
    }
    case 'vessel':
      return t('BREW_CHANGE.LAST_VESSEL');
    case 'stop':
      return t('BREW_CHANGE.STOP_START', { start: t(STARTS[origin.from]) });
    case 'noBrew':
      return t('BREW_CHANGE.NO_BREW');
    case 'noGrind':
      return t(`BREW_CHANGE.${hasBurrs ? 'NO_GRIND_BURRS' : 'NO_GRIND'}`);
    case 'off':
      return t(`BREW_CHANGE.${origin.isElsewhere ? 'OFF_HERE' : 'OFF'}`, {
        method,
      });
    case 'notFilled':
      return t('BREW_CHANGE.NOT_FILLED', { names: namesOf(origin.fields) });
  }
}

/** What is chosen or written in words; everything else is a number. */
const IN_WORDS: ReadonlySet<BrewField['kind']> = new Set<BrewField['kind']>([
  'choice',
  'choices',
  'text',
  'note',
]);

function isInWords(of: ChangedOf, { text }: ReadAs): boolean {
  return of === 'grind_size'
    ? isGrindInWords(text)
    : of !== 'stop' && IN_WORDS.has(BREW_FIELDS[of].kind);
}

/** A number in the digits of values with its unit, or the words that somebody has chosen. */
function valueSentence(of: ChangedOf, value: ReadAs): Sentence {
  const { text, unit = '' } = value;
  return isInWords(of, value) ? text : [{ number: text, unit }];
}

const LONGEST = 60;

/** The beginning of a long note, up to a whole word: it says which one it is. */
function beginning(text: string): string {
  const line = text.replace(/\s*\n\s*/g, ' ');
  const signs = [...line];
  if (signs.length <= LONGEST) {
    return line;
  }
  const cut = signs.slice(0, LONGEST - 1).join('');
  return `${cut.replace(/[.,;:!?]*\s+\S*$/, '')}…`;
}

/** Both whole where they begin alike, or they would look the same. */
function beginnings(one: ReadAs, other: ReadAs): readonly ReadAs[] {
  const [first, second] = [one, other].map(({ text }) => beginning(text));
  return first === second
    ? [one, other]
    : [
        { ...one, text: first },
        { ...other, text: second },
      ];
}

/** Without a value there is a dash. */
function shownValue(of: ChangedOf, value: ReadAs): Sentence {
  return value.text === '' ? NO_VALUE : valueSentence(of, value);
}

/** "250 grams", or "empty". */
function saidValue(
  { text, unit, unitSaid = unit }: ReadAs,
  t: AppText,
): string {
  return text === ''
    ? t('BREW_CHANGE.EMPTY')
    : [text, unitSaid].filter((word) => !!word).join(' ');
}

const BECAME = {
  emptied: 'BREW_CHANGE.CLEARED',
  dropped: 'BREW_CHANGE.REMOVED',
  off: 'BREW_CHANGE.OFF_NOW',
} as const;

function changedRow(
  { of, label, became, ...values }: ChangedValue,
  t: AppText,
): ChangedRow {
  const name = t(label);
  const [before, now] = beginnings(values.before, values.now);
  const word = became === 'changed' ? undefined : t(BECAME[became]);
  // One unit is enough for two numbers that have the same.
  const isUnitTwice = became === 'changed' && before.unit === now.unit;
  return {
    of,
    name,
    before: shownValue(of, isUnitTwice ? { text: before.text } : before),
    now: word ?? shownValue(of, now),
    isInWords: isInWords(of, before) || isInWords(of, now),
    said: t(`BREW_CHANGE.${became === 'dropped' ? 'ROW_GONE' : 'ROW'}`, {
      name,
      before: saidValue(before, t),
      now: word ?? saidValue(now, t),
    }),
  };
}

function takeKey(name: string, value: Sentence, t: AppText): KeptRow['take'] {
  return {
    text: sentenceOf(t, 'BREW_CHANGE.TAKE', { value }),
    taken: t('BREW_CHANGE.TAKEN', { name, value: sentenceText(value) }),
  };
}

function keptRow(
  { of, label, by, now, hint, instead }: KeptValue,
  t: AppText,
): KeptRow {
  const name = t(label);
  const [own, other] = beginnings(now, instead ?? { text: '' });
  const value = valueSentence(of, own);
  const whose = by === 'own' ? 'BREW_SOURCE.OWN' : 'BREW_CHANGE.MEASURED';
  return {
    of,
    name,
    text:
      now.text === ''
        ? t(`BREW_CHANGE.STAYS_${of === 'stop' ? 'OFF' : 'EMPTY'}`, { name })
        : sentenceOf(t, 'BREW_CHANGE.STAYS', { name, value }),
    by: hint ?? t(whose),
    isForAnother: hint !== undefined,
    ...(instead && { take: takeKey(name, valueSentence(of, other), t) }),
  };
}

function rowsOf(
  { changed }: SeenChange,
  t: AppText,
): Pick<ChangeView, 'grind' | 'rows'> {
  const rows = changed.map((value) => changedRow(value, t));
  const grind = rows.find((row) => row.of === 'grind_size' && !row.isInWords);
  return {
    ...(grind && { grind }),
    rows: rows.filter((row) => row !== grind),
  };
}

/** Undefined where nothing can be told or taken back, see `seenChange()`. */
export function toldChange(
  facts: ChangeFacts,
  sources: ChangeViewSources,
): ToldChange | undefined {
  const seen = seenChange(facts);
  if (!seen) {
    return undefined;
  }
  const { words, millOf, titlesOf } = sources;
  const { t } = words;
  const { entry, chosen } = facts.now.facts;
  const { change, values } = entry.draft;
  const kind = chosenKind(change, values);
  const tiles = changeTiles(entry.draft, seen.bringsMill, sources);
  const [lead] = titlesOf(beanPartsOfBrew(values));
  const madeWith = {
    method: chosen.method_of_preparation ?? '',
    hasBurrs: shownBurrName(millOf(values.mill), values) !== '',
    ...(kind === 'beanGone' && { bean: titleText(lead) }),
  };
  const from = changeOrigins(facts, seen, sources).map((origin) =>
    originText(origin, madeWith, words),
  );
  return {
    view: {
      title: t(TITLES[kind]),
      tiles,
      from: joinedSentence(from),
      ...rowsOf(seen, t),
      kept: seen.kept.map((value) => keptRow(value, t)),
    },
    line: changedView(kind, tiles[0].name, seen, words),
    isNews: seen.isNews,
  };
}
