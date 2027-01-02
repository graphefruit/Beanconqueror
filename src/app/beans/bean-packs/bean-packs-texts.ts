import { TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { IBean } from '../../../interfaces/bean/iBean';
import { IMill } from '../../../interfaces/mill/iMill';
import {
  beanCardValue,
  sameValue,
} from '../../../stores/beans/bean-card-rules';
import {
  BeanDetailKey,
  VARIETY,
} from '../../../stores/beans/bean-detail-rules';
import {
  BeanCardKey,
  beanCardLabel,
} from '../../../stores/beans/bean-field-rows-rules';
import {
  brewPeriod,
  PackGrind,
  packGrinds,
} from '../../../stores/beans/pack-brew-rules';
import { numberText, positiveDecimal } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { asShown, grindText, ValueText } from '../../../stores/core/value-text';
import { writtenGrind } from '../../../stores/mills/grind-scale';
import { shownFlavors } from '../../cupping/cupping-texts';
import type { RatingScale } from '../bean-card/bean-card-texts';
import { beanRating } from '../bean-card/bean-card-texts';
import {
  cardValueText,
  freezerTexts,
  labelled,
  PackHistory,
  packName,
  PackTextContext,
} from '../bean-card/pack-card-texts';
import type { PackRow } from '../bean-pack-rows/bean-pack-rows.component';

/** How the page of several bags writes what is the own of one, and how they were ground. */

type BeanEntry = DeepReadonly<IBean>;

/** What the texts of the page are written with. */
export interface PacksPageContext extends PackTextContext {
  readonly currency: string;
  readonly rating: RatingScale;
  readonly translate: TranslateService;
  readonly mills: ReadonlyMap<string, DeepReadonly<IMill>>;
  readonly preparations: ReadonlyMap<string, { readonly name: string }>;
}

/** The bags of one list: a split bag under a line of its own. */
export interface RowList {
  readonly key: string;
  /** "Geröstet 19. Dez." and "160 g in 2 Portionen" above its portions. */
  readonly head?: { readonly name: string; readonly amount: string };
  readonly said: string;
  /** What its portions have in common and the other bags do not. */
  readonly shared?: ValueText;
  readonly rows: readonly PackRow[];
}

/** What all bags can share; a cupping, a cost or a day is that of one, and the head has the roast category. */
export const SHARED_KEYS: ReadonlySet<BeanDetailKey> = new Set<BeanDetailKey>([
  'roast_range',
  'roast',
  'beanMix',
  'decaffeinated',
  'aromatics',
  'cupping_points',
  'flavors',
  'varieties',
  'url',
  'ean_article_number',
  ...VARIETY,
]);
/** The portions of one bag share its age as well. */
export const BAG_KEYS: ReadonlySet<BeanDetailKey> = new Set<BeanDetailKey>([
  'roastingDate',
  'age',
  'bestDate',
  'openDate',
]);

/** The values the page shows once where all bags share them, else at each bag. */
const SHARED: readonly BeanCardKey[] = [
  'roaster',
  'rating',
  'roast_range',
  'roast',
  'bean_roasting_type',
  'beanMix',
  'aromatics',
  'cupping_points',
  'cupped_flavor',
  'country',
  'region',
  'farm',
  'farmer',
  'elevation',
  'variety',
  'processing',
  'harvest_time',
  'certification',
  'percentage',
  'purchasing_price',
  'fob_price',
  'url',
  'ean_article_number',
];

function ownValue(
  bean: BeanEntry,
  key: BeanCardKey,
  context: PacksPageContext,
): ValueText | undefined {
  const { t, language } = context;
  const value = beanCardValue(bean, key);
  if (!value) {
    return undefined;
  }
  if (key === 'rating') {
    const rating = beanRating(bean.rating, context.rating, language, t);
    // The name says what the number is, without a star.
    return rating && { ...rating, shown: rating.stars?.number ?? rating.shown };
  }
  if (key === 'roast_range') {
    const number = numberText(positiveDecimal(bean.roast_range), language, {
      max: 1,
    });
    return asShown(t('BEAN_DETAIL_ROAST_RANGE', { value: number }));
  }
  if ('flavors' in value) {
    const flavors = shownFlavors(value.flavors, context.translate);
    return asShown(flavors.map(({ label }) => label).join(', '));
  }
  return cardValueText(value, context);
}

/**
 * What `bean` holds other than `shared`, the one bean for what all share: each value with
 * its name, its cost where the bags were paid differently (`hasCost`), and container and note
 * of the freezer.
 */
export function ownValues(
  bean: BeanEntry,
  shared: BeanEntry,
  hasCost: boolean,
  context: PacksPageContext,
): ValueText[] {
  const { t } = context;
  const cost = hasCost ? beanCardValue(bean, 'cost') : undefined;
  const { container, note } = freezerTexts(bean, t);
  const isOwnDecaf = !shared.decaffeinated && !!bean.decaffeinated;
  return [
    cost && cardValueText(cost, context),
    isOwnDecaf ? asShown(t('BEAN_DATA_DECAFFEINATED')) : undefined,
    ...SHARED.filter(
      (key) => !sameValue(beanCardValue(bean, key), beanCardValue(shared, key)),
    ).map((key) =>
      labelled(beanCardLabel(key), ownValue(bean, key, context), t),
    ),
    container,
    note,
  ].filter((value) => value !== undefined);
}

/** What all of `portions` hold alike, to be said once for them; nothing of a single one. */
export function inCommon(
  portions: readonly (readonly ValueText[])[],
): ValueText[] {
  const [first, ...others] = portions;
  return others.length === 0
    ? []
    : first.filter(({ shown }) =>
        others.every((values) => values.some((value) => value.shown === shown)),
      );
}

const grindOf = (
  text: string,
  mill: string,
  { mills, language, t }: PacksPageContext,
) => grindText(text, mills.get(mill), language, t) ?? asShown(text);

/** When a bag was brewed with and the last grind size for each method, from its stored `brews`. */
export function packHistory(
  bean: BeanEntry,
  brews: readonly unknown[],
  context: PacksPageContext,
): PackHistory {
  const { t, day, mills, preparations } = context;
  const period = brewPeriod(brews);
  const grinds = new Map<string, ValueText>();
  for (const { preparation, mill, last } of packGrinds(
    brews,
    [bean],
    mills,
    preparations,
  )) {
    if (!grinds.has(preparation)) {
      const name = preparations.get(preparation).name;
      const { shown, spoken } = grindOf(last.text, mill, context);
      grinds.set(preparation, {
        shown: `${name} ${shown}`,
        spoken: `${name} ${spoken}`,
      });
    }
  }
  const joined = (as: 'shown' | 'spoken') =>
    [...grinds.values()].map((grind) => grind[as]).join(', ');
  return {
    period: period && periodText(day(period.from), day(period.to), context),
    grind:
      grinds.size > 0
        ? labelled(
            'BREW_DATA_GRIND_SIZE',
            { shown: joined('shown'), spoken: joined('spoken') },
            t,
          )
        : undefined,
  };
}

/** "14. Dez. bis 22. Dez.", of a single day that day. */
function periodText(
  from: ValueText,
  to: ValueText,
  { t }: PacksPageContext,
): ValueText {
  return from.shown === to.shown
    ? to
    : {
        shown: t('BEAN_PACK_PERIOD', { from: from.shown, to: to.shown }),
        spoken: t('BEAN_PACK_PERIOD', { from: from.spoken, to: to.spoken }),
      };
}

/** The grind size of the coffee with one method and grinder, as the page shows it. */
export interface GrindLine {
  readonly key: string;
  /** "V60 · Comandante C40". */
  readonly name: readonly string[];
  readonly value: ValueText;
  /** The bag it was for, and the last ones of other bags. */
  readonly lines: readonly ValueText[];
}

/** The day a bag was roasted; undefined where its name has none. */
function roastDay(
  bean: BeanEntry,
  { day }: PacksPageContext,
): ValueText | undefined {
  const date = bean.roastingDate
    ? day(moment(bean.roastingDate).unix())
    : undefined;
  return date?.shown ? date : undefined;
}

/** "24" large and "Klicks" small behind it. */
function withUnit(value: ValueText): ValueText {
  const written = writtenGrind(value.shown);
  return {
    ...value,
    figure: written && { number: written.number, unit: written.unit.trim() },
  };
}

export function grindLine(
  { key, preparation, mill, burr, last, earlier }: PackGrind<BeanEntry>,
  context: PacksPageContext,
): GrindLine {
  const { t, mills, preparations } = context;
  const from = roastDay(last.bean, context);
  const line = (as: 'shown' | 'spoken') =>
    from
      ? t('BEAN_PACK_GRIND_FROM', { date: from[as] })
      : t('BEAN_PACK_GRIND_FROM_UNDATED');
  const before = (as: 'shown' | 'spoken') =>
    t('BEAN_PACK_GRIND_BEFORE', {
      values: earlier
        .map(({ text, bean }) => {
          const named = roastDay(bean, context) ?? packName(bean, context);
          return `${grindOf(text, mill, context)[as]} (${named[as]})`;
        })
        .join(', '),
    });
  return {
    key,
    name: [
      preparations.get(preparation).name,
      mills.get(mill).name,
      ...(burr ? [burr] : []),
    ],
    value: withUnit(grindOf(last.text, mill, context)),
    lines: [
      { shown: line('shown'), spoken: line('spoken') },
      ...(earlier.length > 0
        ? [{ shown: before('shown'), spoken: before('spoken') }]
        : []),
    ],
  };
}
