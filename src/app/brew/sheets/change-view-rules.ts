import type { AppText } from '../../../interfaces/i18n/appText';
import {
  joinedSentence,
  sentenceOf,
  sentenceText,
  type Sentence,
} from '../../../interfaces/i18n/sentence';
import { titleText } from '../../../stores/brews/brew-bean-names';
import { beanPartsOfBrew } from '../../../stores/brews/brew-bean-rules';
import { BREW_FIELDS, type BrewField } from '../../../stores/brews/brew-fields';
import {
  changeOrigins,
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
import { chosenKind } from '../../../stores/brews/chosen-kind-rules';
import { isGrindInWords } from '../../../stores/brews/grind-step-rules';
import { NO_VALUE } from '../../../stores/core/number-text';
import { shownBurrName } from '../../../stores/mills/burr-rules';
import { changedView, type ChangedView } from '../brew-form/cards/changed-view';
import { machinesText, titleKey, type ChangeAsked } from './change-title-rules';
import type {
  ChangedRow,
  ChangeView,
  ChosenNames,
  KeptRow,
} from './change-view';
import { chosenNames, type NameSources } from './chosen-names';
import { originText } from './origin-text';

/**
 * What the last choice in a brew has changed, in the words of its sheet and of the line that
 * stays in the form, as a pure function.
 */

export type ChangeViewSources = NameSources & OriginSources;

export interface ToldChange {
  readonly view: ChangeView;
  readonly line: ChangedView;
  /** Its sheet opens by itself. */
  readonly isNews: boolean;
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
    isGone: word !== undefined,
    said: t(`BREW_CHANGE.${became === 'dropped' ? 'ROW_GONE' : 'ROW'}`, {
      name,
      before: saidValue(before, t),
      now: word ?? saidValue(now, t),
    }),
  };
}

function keptRow(
  { of, label, now, hint, instead }: KeptValue,
  t: AppText,
): KeptRow {
  const name = t(label);
  const [own, other] = beginnings(now, instead ?? { text: '' });
  const none = of === 'stop' ? 'BREW_CHANGE.OFF_NOW' : 'BREW_CHANGE.EMPTY';
  const value = valueSentence(of, other);
  return {
    of,
    name,
    value: now.text === '' ? t(none) : valueSentence(of, own),
    ...(hint && { hint }),
    ...(instead && {
      take: {
        text: sentenceOf(t, 'BREW_CHANGE.SUGGESTION', { value }),
        taken: t('BREW_CHANGE.TAKEN', { name, value: sentenceText(value) }),
      },
    }),
  };
}

/** What is named and not worked out, a grinder that came along or what the machine runs. */
function namedRow(
  of: ChangedRow['of'],
  name: string,
  { before = '', now }: ChosenNames,
  t: AppText,
): ChangedRow {
  const gone = t('BREW_CHANGE.REMOVED');
  return {
    of,
    name,
    before: before || NO_VALUE,
    now: now || gone,
    isGone: !now,
    said: t(`BREW_CHANGE.${now ? 'ROW' : 'ROW_GONE'}`, {
      name,
      before: before || t('BREW_CHANGE.EMPTY'),
      now: now || gone,
    }),
  };
}

/** Undefined where nothing can be told or taken back, see `seenChange()`. */
export function toldChange(
  facts: ChangeFacts,
  sources: ChangeViewSources,
  asked: ChangeAsked = { isAsked: false, isOver: false },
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
  const [names, mill] = chosenNames(entry.draft, seen.bringsMill, sources);
  const [lead] = titlesOf(beanPartsOfBrew(values));
  const madeWith = {
    method: chosen.method_of_preparation ?? '',
    hasBurrs: shownBurrName(millOf(values.mill), values) !== '',
    ...(kind === 'beanGone' && { bean: titleText(lead) }),
  };
  const from = changeOrigins(facts, seen, sources).map((origin) =>
    originText(origin, madeWith, words),
  );
  const { programs } = asked;
  const hasOtherProgram = programs && programs.before !== programs.now;
  const rows = [
    ...(mill ? [namedRow('mill', t('BREW_DATA_MILL'), mill, t)] : []),
    ...seen.changed.map((value) => changedRow(value, t)),
    ...(hasOtherProgram
      ? [namedRow('program', t('BREW_CHANGE.PROGRAM'), programs, t)]
      : []),
  ];
  const title = t(titleKey(kind, asked));
  return {
    view: {
      title,
      chosen: names,
      machines: machinesText(asked, t),
      rows,
      kept: seen.kept.map((value) => keptRow(value, t)),
      from: joinedSentence(from),
      stays:
        asked.isOver && kind !== 'source' ? t('BREW_CHANGE.SHOT_STAYS') : '',
    },
    line: changedView(title, names, rows, asked, words),
    // Of a machine as well: nothing is disconnected without asking.
    isNews:
      seen.isNews ||
      hasOtherProgram === true ||
      !!asked.machines?.goes ||
      !!asked.machines?.comes,
  };
}
