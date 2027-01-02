import moment from 'moment';

import { BEAN_ACTION } from '../../../enums/beans/beanAction';
import { IBean } from '../../../interfaces/bean/iBean';
import { AppText } from '../../../interfaces/i18n/appText';
import { BeanRole } from '../../../stores/beans/bean-action-rules';
import {
  BeanCardValue,
  beanLine,
  beanRemaining,
  freezerLines,
  Part,
  PortionLine,
  signOf,
  VISIBLE_PORTIONS,
} from '../../../stores/beans/bean-card-rules';
import { PackCards } from '../../../stores/beans/bean-list-rules';
import { isFrozen, shownAgeInDays } from '../../../stores/beans/bean-rules';
import { BeanUsage } from '../../../stores/beans/bean-usage.store';
import {
  packCount,
  packGrams,
  PackState,
  packState,
  packSum,
} from '../../../stores/beans/pack-card-rules';
import { bagKey } from '../../../stores/beans/pack-group-rules';
import { countKey } from '../../../stores/core/count-key';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  asShown,
  costValue,
  figureText,
  ValueText,
} from '../../../stores/core/value-text';
import { spokenName } from '../../../stores/preparations/preparation-card-rules';
import { PackRow } from '../bean-pack-rows/bean-pack-rows.component';
import { PackWay } from '../bean-pack-rows/bean-pack-ways.component';
import { BeanLinePart } from './bean-card-line.component';

type BeanEntry = DeepReadonly<IBean>;

/** What the texts of bags are written with. */
export interface PackTextContext {
  readonly t: AppText;
  readonly language: string;
  /** A time in seconds as a day, with its year only outside the current one. */
  readonly day: (at: number) => ValueText;
  readonly usageOf: (uuid: string) => BeanUsage;
  /** The day the ages are read on. */
  readonly today: number;
}

/** The words of a part of a line or of a value. */
export function wordsOf(part: Part, t: AppText): string {
  return 'key' in part ? t(part.key) : part.text;
}

/** A value of the card as shown and said; its aromas are drawn another way. */
export function cardValueText(
  value: BeanCardValue,
  {
    t,
    language,
    day,
    currency,
  }: Pick<PackTextContext, 't' | 'language' | 'day'> & {
    readonly currency: string;
  },
): ValueText | undefined {
  if ('date' in value) {
    return day(moment(value.date).unix());
  }
  if ('flavors' in value) {
    return undefined;
  }
  return 'cost' in value
    ? costValue(value.cost, language, currency)
    : asShown(wordsOf(value, t));
}

/** "Behälter: Rohr": a value with its name; undefined without one. */
export function labelled(
  label: string,
  value: ValueText | undefined,
  t: AppText,
): ValueText | undefined {
  return value?.shown
    ? {
        shown: `${t(label)}: ${value.shown}`,
        spoken: `${t(label)}: ${value.spoken}`,
      }
    : undefined;
}

/** Container and note of a bean in the freezer, each with its name. */
export function freezerTexts(
  bean: BeanEntry,
  t: AppText,
): { readonly container?: ValueText; readonly note?: ValueText } {
  const { container, note } = freezerLines(bean);
  return {
    container: labelled(
      'BEAN_DATA_FROZEN_STORAGE_TYPE',
      container ? asShown(t(container)) : undefined,
      t,
    ),
    note: labelled('BEAN_DATA_FROZEN_NOTE', asShown(note), t),
  };
}

const PACK_WORDS: Readonly<Record<PackState, string>> = {
  opened: 'BEAN_PACK_OPENED',
  full: 'BEAN_PACK_FULL',
  empty: 'VALUE_REST_EMPTY',
};

/** "angebrochen", "voll" or "leer"; '' where nothing says so, and in the archive. */
export function packWord(
  bean: BeanEntry,
  { t, usageOf }: Pick<PackTextContext, 't' | 'usageOf'>,
): string {
  const state = bean.finished ? undefined : packState(bean, usageOf);
  return state ? t(PACK_WORDS[state]) : '';
}

/** "Geröstet 8. Dez.", else "Gekauft 2. Dez.", else "ohne Röstdatum". */
export function packName(
  bean: Pick<BeanEntry, 'roastingDate' | 'buyDate'>,
  { t, day }: Pick<PackTextContext, 't' | 'day'>,
): ValueText {
  for (const [key, stored] of [
    ['BEAN_PACK_ROASTED', bean.roastingDate],
    ['BEAN_PACK_BOUGHT', bean.buyDate],
  ]) {
    const date = stored ? day(moment(stored).unix()) : undefined;
    if (date?.shown) {
      return {
        shown: t(key, { date: date.shown }),
        spoken: t(key, { date: date.spoken }),
      };
    }
  }
  const undated = t('BEAN_CARD_NO_ROAST_DATE');
  return { shown: undated, spoken: undated };
}

/**
 * "3 Packungen · 678 g", with thawed portions "2 Packungen · 1 Portion ·
 * 508 g"; "2 von 3 Packungen" without a sum while a filter leaves some out.
 * Archived bags have no sum, nor have those where the weight of one is missing.
 */
export function packLine(
  { beans, total }: Pick<PackCards<BeanEntry>, 'beans' | 'total'>,
  { t, language, usageOf }: PackTextContext,
): ValueText {
  const shown = packCount(beans);
  const counted = (count: number, all: number, prefix: string, of: string) =>
    all === 0
      ? []
      : [
          count === all
            ? t(countKey(prefix, count, language).key, { count })
            : t(countKey(of, all, language).key, { shown: count, count: all }),
        ];
  const counts = [
    ...counted(
      shown.packs,
      total.packs,
      'BEAN_PACK_COUNT',
      'BEAN_PACK_COUNT_OF',
    ),
    ...counted(
      shown.portions,
      total.portions,
      'BEAN_CARD_PORTIONS',
      'BEAN_PACK_PORTIONS_OF',
    ),
  ];
  const isWhole =
    shown.packs === total.packs && shown.portions === total.portions;
  const sum =
    isWhole && !beans[0].finished ? packSum(beans, usageOf) : undefined;
  if (sum === undefined) {
    return { shown: counts.join(' · '), spoken: spokenName(counts) };
  }
  const grams = numberText(sum, language, { max: 1 });
  const empty = t(PACK_WORDS.empty);
  return {
    shown: [...counts, sum > 0 ? figureText(grams, 'g').shown : empty].join(
      ' · ',
    ),
    spoken: spokenName([
      ...counts,
      sum > 0 ? t('BEAN_PACK_SUM_SCREEN_READER', { restGrams: grams }) : empty,
    ]),
  };
}

/**
 * "1 Packung gefroren · 250 g", of split bags "· 160 g in 2 Portionen"; without the grams where
 * the weight of one is missing.
 */
export function frozenPacksLine(
  beans: readonly BeanEntry[],
  { t, language, usageOf }: PackTextContext,
): ValueText {
  const bags = new Set(beans.map(bagKey)).size;
  const count = t(countKey('BEAN_PACK_FROZEN', bags, language).key, {
    count: bags,
  });
  const sum = packSum(beans, usageOf);
  if (sum === undefined) {
    return asShown(count);
  }
  const amount = gramsOf(sum, beans.length > bags ? beans.length : 0, {
    t,
    language,
  });
  return {
    shown: `${count} · ${amount.shown}`,
    spoken: spokenName([count, amount.spoken]),
  };
}

/** "250 g", or with the number of `portions` "160 g in 2 Portionen". */
export function gramsOf(
  sum: number,
  portions: number,
  { t, language }: Pick<PackTextContext, 't' | 'language'>,
): ValueText {
  const grams = numberText(sum, language, { max: 1 });
  const { shown } = figureText(grams, 'g');
  return portions > 0
    ? {
        shown: t(countKey('BEAN_PACK_IN_PORTIONS', portions, language).key, {
          grams: shown,
          count: portions,
        }),
        spoken: t(
          countKey('BEAN_PACK_IN_PORTIONS_SCREEN_READER', portions, language)
            .key,
          { portionGrams: grams, count: portions },
        ),
      }
    : {
        shown,
        spoken: t('BEAN_PACK_ROW_GRAMS_SCREEN_READER', { bagGrams: grams }),
      };
}

/**
 * The quiet rows below the bags of a card in stock: "Alle Packungen · 7" where they are more
 * than it lists, then the frozen and the archived ones, which an archived card leaves out.
 */
export function packWays(
  { beans, others }: PackCards<BeanEntry>,
  showArchive: boolean,
  context: PackTextContext,
): PackWay[] {
  const { t, language } = context;
  const archived = showArchive ? (others?.archived ?? 0) : 0;
  const isArchive = beans[0].finished;
  const ways: PackWay[] = [];
  if (others && beans.length > VISIBLE_PORTIONS) {
    const all = t('BEAN_PACKS_ALL');
    const count = others.bags - (showArchive || isArchive ? 0 : others.past);
    ways.push({
      icon: 'beanconqueror-nodo-layers',
      shown: `${all}\u00a0· ${count}`,
      said: t('BEAN_PACKS_ALL_SCREEN_READER', { bagCount: count }),
    });
  }
  if (!isArchive && others?.frozen.length > 0) {
    const { shown, spoken } = frozenPacksLine(others.frozen, context);
    ways.push({
      part: 'frozen',
      icon: 'beanconqueror-nodo-snowflake',
      shown,
      said: spoken,
    });
  }
  if (!isArchive && archived > 0) {
    const shown = t(countKey('BEAN_PACK_EARLIER', archived, language).key, {
      count: archived,
    });
    ways.push({
      part: 'archive',
      icon: 'archive-outline',
      shown,
      said: shown,
    });
  }
  return ways;
}

/** The key after the row of a bag: brewing, archiving an empty one, or taking one back. */
export function packAction(
  bean: BeanEntry,
  usageOf: PackTextContext['usageOf'],
): { readonly role: BeanRole; readonly label: string; readonly said: string } {
  if (bean.finished) {
    return {
      role: BEAN_ACTION.UNARCHIVE,
      label: 'BEANS_UNARCHIVE',
      said: 'BEAN_PACK_UNARCHIVE_SCREEN_READER',
    };
  }
  return packState(bean, usageOf) === 'empty'
    ? {
        role: BEAN_ACTION.BEANS_CONSUMED,
        label: 'BEANS_CONSUMED',
        said: 'BEAN_PACK_ARCHIVE_SCREEN_READER',
      }
    : {
        role: 'BREW',
        label: 'BEAN_ACTION_BREW',
        said: 'BEAN_PACK_BREW_SCREEN_READER',
      };
}

/** "178 g von 250 g", "250 g" of a full bag and of an archived one; the grams said in words. */
export function packRest(bean: BeanEntry, context: PackTextContext): ValueText {
  const { t, language, usageOf } = context;
  const rest = packGrams(bean, usageOf);
  if (rest === undefined) {
    return asShown(t('BEAN_CARD_NO_WEIGHT'));
  }
  const number = (grams: number) => numberText(grams, language, { max: 1 });
  const weight = number(bean.weight);
  if (bean.finished || rest >= bean.weight) {
    return {
      shown: figureText(weight, 'g').shown,
      spoken: t('BEAN_PACK_ROW_GRAMS_SCREEN_READER', { bagGrams: weight }),
    };
  }
  const params = { rest: number(rest), weight };
  return {
    shown: t('VALUE_REST', params),
    spoken: t('VALUE_REST_SAID', params),
  };
}

/** "14 Tage alt" in the row of a bag; none of an empty or archived one. */
export function packAge(bean: BeanEntry, context: PackTextContext): string {
  return bean.finished || packState(bean, context.usageOf) === 'empty'
    ? ''
    : ageWords(bean, context);
}

/** "14 Tage alt", of an empty bag as well; '' without a roast date. */
export function ageWords(
  bean: BeanEntry,
  { t, language, usageOf, today }: PackTextContext,
): string {
  const { lastBrewAt } = usageOf(bean.config.uuid);
  const days = shownAgeInDays(bean, today, lastBrewAt);
  if (days === undefined) {
    return '';
  }
  const { key, params } = countKey('BEAN_AGE.DAYS_OLD', days, language);
  return t(key, params);
}

/** "4 Brühungen", "zuletzt 22. Dez." of a bag brewed with. */
function packBrews(
  bean: BeanEntry,
  { t, language, usageOf, day }: PackTextContext,
  period?: ValueText,
): ValueText[] {
  const { brews, lastBrewAt } = usageOf(bean.config.uuid);
  if (brews <= 0) {
    return [];
  }
  const count = numberText(brews, language, { max: 0 });
  const last = lastBrewAt === undefined ? undefined : day(lastBrewAt);
  const counted = asShown(
    t(countKey('BEAN_PACK_BREWS', brews, language).key, { count }),
  );
  if (period) {
    return [counted, period];
  }
  return [
    counted,
    ...(last
      ? [
          {
            shown: t('BEAN_PACK_LAST_BREW', { date: last.shown }),
            spoken: t('BEAN_PACK_LAST_BREW', { date: last.spoken }),
          },
        ]
      : []),
  ];
}

/** What the page of the bags says of one besides its card, which has no room for it. */
export interface PackHistory {
  /** "14. Dez. bis 22. Dez.": when it was brewed with. */
  readonly period?: ValueText;
  /** "Mahlgrad: V60 24 Klicks". */
  readonly grind?: ValueText;
}

export const join = (texts: readonly ValueText[]) => ({
  shown: texts.map(({ shown }) => shown).join(' · '),
  spoken: texts.map(({ spoken }) => spoken).join(', '),
});

/** The state of a bag in the freezer with its frozen id, as shown and said. */
function packFreezer(
  bean: BeanEntry,
  t: AppText,
): { readonly line: BeanLinePart[]; readonly said: string[] } {
  const [state] = beanLine(bean, new Set()).state;
  if (!state) {
    return { line: [], said: [] };
  }
  const word = wordsOf(state, t);
  const id = bean.frozenId;
  return {
    line: [{ text: word, sign: signOf(state) }, ...(id ? [{ text: id }] : [])],
    said: [word, id ? `${t('BEAN_DATA_FROZEN_ID')} ${id}` : ''],
  };
}

/**
 * The row of a bag by its roast date: its age, its time in the freezer, what is left of it
 * over a bar, its brews, and the values that are its own. On the page of the bags
 * (`history`) those stand with the rest, below it when it was brewed with and how it was
 * ground.
 */
export function packRow(
  bean: BeanEntry,
  own: readonly ValueText[],
  context: PackTextContext,
  history?: PackHistory,
): PackRow {
  const { t, usageOf } = context;
  const name = packName(bean, context);
  const age = packAge(bean, context);
  const word = packWord(bean, context);
  const brews = packBrews(bean, context, history?.period);
  // Without brews there is no further line, so they join the rest.
  const isWithRest = !!history || brews.length === 0;
  const line = [
    packRest(bean, context),
    ...(word ? [asShown(word)] : []),
    ...(isWithRest ? own : []),
  ];
  const more = join(
    brews.length > 0 && !isWithRest ? [...brews, ...own] : brews,
  );
  const { share } = beanRemaining(bean, usageOf(bean.config.uuid));
  const freezer = packFreezer(bean, t);
  return {
    uuid: bean.config.uuid,
    name: name.shown,
    end: age,
    line: [
      ...freezer.line,
      ...line.map(({ shown }) => ({
        text: shown,
        ...(shown === word ? { whole: true } : {}),
      })),
    ],
    share: bean.finished || !share ? undefined : share,
    ...(isFrozen(bean) ? { frozen: true } : {}),
    description: more.shown,
    descriptionSaid: [more.spoken, history?.grind?.spoken]
      .filter((text) => !!text)
      .join(', '),
    ...(history?.grind ? { grind: history.grind.shown } : {}),
    said: spokenName([
      name.spoken,
      age,
      ...freezer.said,
      ...line.map(({ spoken }) => spoken),
    ]),
  };
}

/** The bags of a card in their order, each with its key. Red is only "Brühen" of the first. */
export function packRows(
  beans: readonly BeanEntry[],
  ownValues: (bean: BeanEntry) => readonly ValueText[],
  context: PackTextContext,
): PackRow[] {
  return beans.map((bean, index): PackRow => {
    const action = packAction(bean, context.usageOf);
    return {
      ...packRow(bean, ownValues(bean), context),
      action: context.t(action.label),
      actionSaid: context.t(action.said, {
        packName: packName(bean, context).spoken,
      }),
      primary: index === 0 && action.role === 'BREW',
    };
  });
}

/**
 * The row of a portion by its number: "Portion 1" with its frozen id, its state and what is
 * left of it, said "Portion 1, 25 g, Frozen ID KO1". That its weight is missing it says
 * where another of the `lines` has one.
 */
export function portionRow(
  { portion, number, grams }: PortionLine<BeanEntry>,
  lines: readonly { readonly grams: number | undefined }[],
  { t, language }: Pick<PackTextContext, 't' | 'language'>,
): PackRow {
  const name = t('BEAN_CARD_PORTION', { number });
  const id = portion.frozenId;
  const weight =
    grams !== undefined
      ? figureText(numberText(grams, language, { max: 1 }), 'g').shown
      : lines.some((line) => line.grams !== undefined)
        ? t('BEAN_CARD_NO_WEIGHT')
        : '';
  const [state] = beanLine(portion, new Set(), true).state;
  return {
    uuid: portion.config.uuid,
    name,
    end: id,
    line: [
      ...(state ? [{ text: wordsOf(state, t), sign: signOf(state) }] : []),
      ...(weight ? [{ text: weight }] : []),
    ],
    description: '',
    said: [name, weight, id ? `${t('BEAN_DATA_FROZEN_ID')} ${id}` : '']
      .filter((text) => !!text)
      .join(', '),
  };
}
