import { omit } from 'lodash';
import type moment from 'moment';

import type { AppText } from '../../interfaces/i18n/appText';
import {
  sentenceOf,
  sentenceText,
  type Sentence,
} from '../../interfaces/i18n/sentence';
import { listText } from '../core/list-text';
import { languageTag } from '../core/number-text';
import { isStoredObject, textField } from '../core/stored-entry-fields';
import { timeText } from '../core/value-text';
import {
  DateFormats,
  preparationLastUsed,
} from '../preparations/preparation-card-rules';
import {
  BrewDraft,
  BrewSource,
  DRAFT_FIELDS,
  DraftField,
  Origin,
} from './brew-draft';
import { GRIND_FIELDS } from './brew-draft-mill-rules';
import { ALWAYS_KEPT, emptied, isOfParts } from './brew-draft-rules';
import type { BrewEntry, LeftOut } from './brew-entry';
import { withoutChange } from './brew-entry-rules';
import { beanAsGroup, brewRef } from './brew-prefill-index';

/**
 * Which earlier brew the values of another one come from, as pure functions: what the line
 * below the title says of it, and how a brew is emptied of all that was filled in.
 */

/** The recipe first, as a grind size can be that of another brew, with the same bean. */
const FILLED: readonly DraftField[] = [
  ...DRAFT_FIELDS.filter(
    (field) =>
      !ALWAYS_KEPT.has(field) && !GRIND_FIELDS.some((grind) => grind === field),
  ),
  ...GRIND_FIELDS,
];

/** The earlier brew; undefined where nothing was filled in, or all of it is another value by now. */
export function filledFrom({
  origins,
}: Pick<BrewDraft, 'origins'>): BrewSource | undefined {
  // The target can be older than all the rest, as not every brew has one.
  return FILLED.filter((field) => field !== 'target_weight')
    .map((field) => origins[field])
    .find(isOfBrew);
}

function isOfBrew(
  origin: Origin | undefined,
): origin is Origin & { readonly kind: 'prefilled' } & BrewSource {
  return origin?.kind === 'prefilled' && 'brew' in origin;
}

/** A bean that something was brewed with before, and when that was, in unix seconds. */
export interface EarlierBean {
  readonly bean: string;
  readonly at: number;
}

/**
 * The bean that the grind size of a brew was filled in from, where the brew has another one. It
 * goes by the brew it comes from and not by the rule that found that, as each of them can.
 */
export function beanOfGrind(
  { values, origins }: Pick<BrewDraft, 'values' | 'origins'>,
  brewOf: (uuid: string) => unknown,
): EarlierBean | undefined {
  const origin = origins.grind_size;
  const brew = isOfBrew(origin) ? brewOf(origin.brew) : undefined;
  return isStoredObject(brew) &&
    beanAsGroup(brew) !== beanAsGroup({ bean: values.bean })
    ? { bean: textField(brew, 'bean'), at: brewRef(brew).at }
    : undefined;
}

export interface SourceWords {
  readonly t: AppText;
  readonly language: string;
  /** For a day before yesterday. */
  readonly formats: DateFormats;
  readonly now: moment.Moment;
}

/** The line below the title of a brew that has not started; empty where there is nothing to say. */
export interface SourceLine {
  /** "Filled in like today, 07:42", or "Draft from 09:41". */
  readonly text?: string;
  /** The same where there is little room: "like today, 07:42". */
  readonly short?: string;
  /** "without Kiambu AA (archived)". */
  readonly without?: string;
}

/** `keptAt` is when the brew was put aside, in unix seconds. */
export function sourceLine(
  { draft, leftOut }: Pick<BrewEntry, 'draft' | 'leftOut'>,
  words: SourceWords,
  keptAt?: number,
): SourceLine {
  return {
    ...(keptAt === undefined
      ? filledText(filledFrom(draft), words)
      : draftText(keptAt, words)),
    ...(leftOut.length > 0 && { without: withoutText(leftOut, words) }),
  };
}

function filledText(
  source: BrewSource | undefined,
  words: SourceWords,
): SourceLine {
  if (!source) {
    return {};
  }
  const { t } = words;
  const when = whenText(source.at, words);
  return {
    text: t('BREW_SOURCE.FILLED_LIKE', { when }),
    short: t('BREW_SOURCE.FILLED_LIKE_SHORT', { when }),
  };
}

function draftText(at: number, words: SourceWords): SourceLine {
  const text = words.t('BREW_SOURCE.DRAFT', { when: keptWhen(at, words) });
  return { text, short: text };
}

/** When a brew was put aside, in unix seconds: nearly always today, where the time is enough. */
export function keptWhen(at: number, words: SourceWords): string {
  const { language, now } = words;
  const isOfToday = at >= now.clone().startOf('day').unix();
  return isOfToday ? timeText(at, language) : whenText(at, words);
}

/** "today, 07:42", "yesterday, 15:20", and before that the day alone. */
export function whenText(at: number, words: SourceWords): string {
  return sentenceText(whenSentence(at, words));
}

/** The same as a name of its own: "Today, 07:42". */
export function whenTitle(at: number, words: SourceWords): string {
  const text = whenText(at, words);
  const [first] = text;
  return (
    first.toLocaleUpperCase(languageTag(words.language)) +
    text.slice(first.length)
  );
}

/** The same with its time in the digits of values. */
export function whenSentence(at: number, words: SourceWords): Sentence {
  const { t, language, formats, now } = words;
  if (at <= 0) {
    return t('BREW_SOURCE.EARLIER_BREW');
  }
  const day = preparationLastUsed(at, t, formats, now);
  const isRecent = at >= now.clone().subtract(1, 'day').startOf('day').unix();
  const time = { number: timeText(at, language), unit: '' };
  return isRecent ? sentenceOf(t, 'BREW_SOURCE.WHEN', { day, time }) : day;
}

const DELETED: Readonly<Record<LeftOut['of'], string>> = {
  bean_type: 'BREW_SOURCE.DELETED_BEAN',
  method_of_preparation: 'BREW_SOURCE.DELETED_METHOD',
  mill: 'BREW_SOURCE.DELETED_GRINDER',
};

function withoutText(
  leftOut: readonly LeftOut[],
  { t, language }: SourceWords,
): string {
  const archived = (name: string) => t('BREW_SOURCE.ARCHIVED', { name });
  const names = leftOut.map(({ name }) => name);
  const areAllArchived = leftOut.every(({ gone }) => gone === 'archived');
  const deletedBeans = leftOut.filter(
    ({ of, gone }) => of === 'bean_type' && gone === 'deleted',
  );
  const said = leftOut.map(({ of, name, gone }) => {
    if (gone !== 'deleted') {
      return gone ? archived(name) : name;
    }
    return of === 'bean_type' && deletedBeans.length > 1
      ? t('BREW_SOURCE.DELETED_BEANS')
      : t(DELETED[of]);
  });
  return t('BREW_SOURCE.WITHOUT', {
    names: areAllArchived
      ? archived(listText(names, language))
      : listText([...new Set(said)], language),
  });
}

/** The fields whose values were filled in, so that "Empty" would leave them out. */
export function prefilledIn({
  origins,
}: Pick<BrewDraft, 'origins'>): readonly DraftField[] {
  return FILLED.filter((field) => origins[field]?.kind === 'prefilled');
}

/**
 * "Empty": what was filled in goes, as if prefilling were off. Bean, method and grinder stay
 * chosen, several beans with their weights, and what somebody has entered stays as well.
 */
export function withoutPrefilled(entry: BrewEntry): BrewEntry {
  const { values, origins } = entry.draft;
  const filled = prefilledIn(entry.draft);
  const goes = filled.filter((field) => !isOfParts(field, values));
  return withoutChange({
    ...entry,
    draft: {
      ...entry.draft,
      values: Object.assign({ ...values }, ...goes.map(emptied)),
      origins: omit(origins, filled),
    },
    leftOut: [],
  });
}
