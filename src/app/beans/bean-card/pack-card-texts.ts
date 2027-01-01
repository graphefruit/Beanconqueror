import moment from 'moment';

import { BEAN_ACTION } from '../../../enums/beans/beanAction';
import { IBean } from '../../../interfaces/bean/iBean';
import { AppText } from '../../../interfaces/i18n/appText';
import { BeanRole } from '../../../stores/beans/bean-action-rules';
import {
  beanRemaining,
  THAWED_KEY,
} from '../../../stores/beans/bean-card-rules';
import { PackCards } from '../../../stores/beans/bean-list-rules';
import { shownAgeInDays } from '../../../stores/beans/bean-rules';
import { BeanUsage } from '../../../stores/beans/bean-usage.store';
import {
  packCount,
  packGrams,
  PackState,
  packState,
  packSum,
} from '../../../stores/beans/pack-card-rules';
import { countKey } from '../../../stores/core/count-key';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  asShown,
  figureText,
  ValueText,
} from '../../../stores/core/value-text';
import { spokenName } from '../../../stores/preparations/preparation-card-rules';
import { PackRow } from '../bean-pack-rows/bean-pack-rows.component';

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
function packRest(bean: BeanEntry, context: PackTextContext): ValueText {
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

/** "14 Tage alt"; none of an empty or archived bag. */
function packAge(
  bean: BeanEntry,
  { t, language, usageOf, today }: PackTextContext,
): string {
  const usage = usageOf(bean.config.uuid);
  const days =
    bean.finished || packState(bean, usageOf) === 'empty'
      ? undefined
      : shownAgeInDays(bean, today, usage.lastBrewAt);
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
): ValueText[] {
  const { brews, lastBrewAt } = usageOf(bean.config.uuid);
  if (brews <= 0) {
    return [];
  }
  const count = numberText(brews, language, { max: 0 });
  const last = lastBrewAt === undefined ? undefined : day(lastBrewAt);
  return [
    asShown(t(countKey('BEAN_PACK_BREWS', brews, language).key, { count })),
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

/**
 * The bags of a card in their order, each by its roast date: its age, its time
 * in the freezer, what is left of it over a bar, its brews, and the values
 * that are its own (`ownValues`). Red is only "Brühen" of the first.
 */
export function packRows(
  beans: readonly BeanEntry[],
  ownValues: (bean: BeanEntry) => readonly ValueText[],
  context: PackTextContext,
): PackRow[] {
  const { t, usageOf } = context;
  return beans.map((bean, index): PackRow => {
    const name = packName(bean, context);
    const age = packAge(bean, context);
    const rest = packRest(bean, context);
    const word = packWord(bean, context);
    const brews = packBrews(bean, context);
    const own = ownValues(bean);
    const isThawed = !!bean.frozenDate && !!bean.unfrozenDate;
    // Without brews there is no further line, so they join the rest.
    const line = [
      rest,
      ...(word ? [asShown(word)] : []),
      ...(brews.length ? [] : own),
    ];
    const more = brews.length ? [...brews, ...own] : [];
    const { share } = beanRemaining(bean, usageOf(bean.config.uuid));
    const action = packAction(bean, usageOf);
    return {
      uuid: bean.config.uuid,
      name: name.shown,
      end: age,
      line: [
        ...(isThawed
          ? [
              { text: t(THAWED_KEY), sign: 'thawed' as const },
              ...(bean.frozenId ? [{ text: bean.frozenId }] : []),
            ]
          : []),
        ...line.map(({ shown }) => ({
          text: shown,
          ...(shown === word ? { whole: true } : {}),
        })),
      ],
      share: bean.finished || !share ? undefined : share,
      description: more.map(({ shown }) => shown).join(' · '),
      descriptionSaid: more.map(({ spoken }) => spoken).join(', '),
      said: spokenName([
        name.spoken,
        age,
        isThawed ? t(THAWED_KEY) : '',
        isThawed && bean.frozenId
          ? `${t('BEAN_DATA_FROZEN_ID')} ${bean.frozenId}`
          : '',
        ...line.map(({ spoken }) => spoken),
      ]),
      action: t(action.label),
      actionSaid: t(action.said, { packName: name.spoken }),
      primary: index === 0 && action.role === 'BREW',
    };
  });
}
