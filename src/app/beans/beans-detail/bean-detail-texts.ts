import { storedNumber } from '../../../classes/storedFields';
import { CardValue } from '../../../components/ui/card-values/card-values.component';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { AppText } from '../../../interfaces/i18n/appText';
import {
  BeanDetailKey,
  VARIETY,
} from '../../../stores/beans/bean-detail-rules';
import { beanFieldLabel } from '../../../stores/beans/bean-field-rows-rules';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  amountValue,
  asShown,
  costValue,
  figureText,
  ValueText,
} from '../../../stores/core/value-text';

/**
 * How the details of a bean and of a green bean write what both have: the
 * cell of a value and the values of an origin.
 */

/** Values over the full width: long texts and names. */
const WIDE: readonly BeanDetailKey[] = [
  'aromatics',
  'flavors',
  'cupping',
  'cupping_note',
  'url',
  'frozenNote',
  'roaster_machine',
  'certification',
];

/** A price is named in the line of an origin: two amounts alike are told apart. */
const PRICES: readonly BeanDetailKey[] = ['purchasing_price', 'fob_price'];

/** A value as shown; said the same unless it says otherwise. */
export type DetailText = Partial<ValueText> & { readonly shown: string };

/** The value `key` under its `label`; no cell without a text. */
export function detailCell(
  key: BeanDetailKey,
  label: string,
  text: DetailText | undefined,
  link = false,
): CardValue[] {
  return text?.shown
    ? [
        {
          key,
          label,
          shown: text.shown,
          spoken: text.spoken,
          figure: text.figure,
          wide: WIDE.includes(key) || undefined,
          link: link || undefined,
        },
      ]
    : [];
}

/** The points of the roaster: a number as a figure, as they may also be a text. */
export function scoreText(stored: string | undefined): ValueText | undefined {
  const text = String(stored ?? '').trim();
  return /^\d+([.,]\d+)?$/.test(text) ? figureText(text) : asShown(text);
}

/** "example.org/kiambu": a web address without what every one begins with. */
export function webAddress(url: string | undefined): string {
  return String(url ?? '')
    .trim()
    .replace(/^https?:\/\//i, '');
}

/** An origin as stored; of a green bean of an older version also null. */
type Origin = DeepReadonly<IBeanInformation> | null | undefined;

/** What the texts of an origin depend on besides the origin. */
export interface OriginWords {
  readonly t: AppText;
  readonly language: string;
  readonly currency: string;
}

/**
 * The value `key` of an origin: a height in m, its share in %, a price in the
 * currency of the settings, any other as stored; undefined without one.
 */
export function originText(
  origin: Origin,
  key: BeanDetailKey,
  { language, currency }: OriginWords,
): ValueText | undefined {
  const stored = origin?.[key as keyof IBeanInformation];
  const value = String(stored ?? '').trim();
  if (value === '' || value === '0') {
    return undefined;
  }
  if (key === 'elevation' && /^\d+ ?m?$/.test(value)) {
    return amountValue(parseInt(value, 10), 'm', language, 0);
  }
  if (key === 'percentage' && storedNumber(stored) > 0) {
    return amountValue(storedNumber(stored), '%', language);
  }
  const price = PRICES.includes(key) ? storedNumber(stored) : 0;
  return price > 0
    ? costValue(price, language, currency)
    : { shown: value, spoken: value };
}

/** One line per origin of several: its share, then what is known of it, prices named. */
export function originLines(
  origins: readonly Origin[],
  words: OriginWords,
): CardValue[] {
  const { t, language } = words;
  return origins.flatMap((origin, index) => {
    const parts = VARIETY.filter((key) => key !== 'percentage').flatMap(
      (key) => {
        const text = originText(origin, key, words);
        if (!text) {
          return [];
        }
        return PRICES.includes(key)
          ? `${t(beanFieldLabel(key))} ${text.shown}`
          : text.shown;
      },
    );
    const share = storedNumber(origin?.percentage);
    const number = { number: index + 1 };
    const label =
      share > 0
        ? t('BEAN_DETAIL_VARIETY_SHARE', {
            ...number,
            share: numberText(share, language, { max: 1 }),
          })
        : t('BEAN_DETAIL_VARIETY', number);
    return parts.length > 0
      ? [
          {
            key: `variety-${index}`,
            label,
            shown: parts.join(' · '),
            wide: true,
          },
        ]
      : [];
  });
}
