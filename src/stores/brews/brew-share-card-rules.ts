import type { Bean } from '../../classes/bean/bean';
import type { Brew } from '../../classes/brew/brew';
import type { ListViewBrewParameter } from '../../classes/parameter/listViewBrewParameter';
import type { Preparation } from '../../classes/preparation/preparation';
import { brewQuantityTypeName } from '../../enums/brews/brewQuantityTypes';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { AppText } from '../../interfaces/i18n/appText';
import { vesselText } from '../vessels/vessel-rules';
import { brewSource, shownForeignText } from './brew-source-rules';

/** Texts the brew only knows with the settings and the other stores. */
export interface BrewShareTexts {
  readonly date: string;
  readonly time: string;
  readonly ratio: string;
  readonly brewTime: string;
  readonly extractionYield: string;
  readonly temperatureTime: string;
  readonly bloomingTime: string;
  readonly firstDripTime: string;
  /** The bean feed with its word, as "feed 60". */
  readonly millFeed: string;
  readonly water: string;
  readonly beanAge: string;
  readonly tools: readonly string[];
  readonly flavors: readonly string[];
}

export interface BrewShareSource {
  readonly brew: Brew;
  readonly bean?: Pick<
    Bean,
    'name' | 'roaster' | 'roastingDate' | 'isFrozen' | 'isUnfrozen'
  >;
  readonly preparation?: Pick<
    Preparation,
    | 'name'
    | 'style_type'
    | 'use_custom_parameters'
    | 'visible_list_view_parameters'
  >;
  readonly millName: string;
  /** The vessel of the brew, when it has one that is stored. */
  readonly vessel?: { readonly name: string; readonly weight: number };
  /** The burrs beside the grind size, '' where the brew shows none. */
  readonly burrName?: string;
  /**
   * A brew of several beans: their names and shares. Frozen, roaster and age
   * then belong to no single bean, so `bean` is left out.
   */
  readonly beans?: {
    readonly name: string;
    readonly roaster: string;
    readonly shares: string;
  };
  /** What the settings show on brew cards. */
  readonly listParameters: ListViewBrewParameter;
  /**
   * The highest rating, when it is not 5 whole or half stars: the rating is
   * then shown as a number of it.
   */
  readonly customRatingMax?: number;
  readonly texts: BrewShareTexts;
  readonly formatNumber: (value: number) => string;
}

export interface BrewShareRow {
  readonly labelKey: string;
  readonly value: string;
  /** Takes the whole width, as lists and long text do on the brew card. */
  readonly wide: boolean;
}

export interface BrewShareCard {
  readonly best: boolean;
  readonly favourite: boolean;
  readonly date: string;
  readonly time: string;
  /** A snowflake before the bean; in brackets once the beans are thawed. */
  readonly frozen?: 'frozen' | 'unfrozen';
  readonly bean: string;
  readonly roaster: string;
  readonly rating?: ShareCardRating;
  /** Where an imported brew came from, without the device. */
  readonly imported?: string;
  readonly rows: readonly BrewShareRow[];
  /** Offered with a switch, as it is the one part that can be personal. */
  readonly note: string;
  /** The brew card shows the note, so the picture starts with it. */
  readonly noteShown: boolean;
}

export const SHARE_CARD_MAX_STARS = 5;

/** So much of the name of another app stands on the picture. */
const LONGEST_SOURCE = 40;

/** Whole or half stars out of 5, or a custom rating as "8.5/10". */
export interface ShareCardRating {
  readonly stars?: number;
  readonly value?: string;
  /** The custom rating as a number and its highest value, as said. */
  readonly number?: string;
  readonly max?: number;
}

/**
 * What the shared picture of a brew shows: the brew card as the app shows it,
 * with the fields the settings show and the empty ones left out. Place, price
 * and purchase date are never on it; the brew card does not show them either.
 */
export function brewShareCard(source: BrewShareSource): BrewShareCard {
  const { brew, preparation, texts } = source;
  const visible = (key: keyof ListViewBrewParameter): boolean =>
    preparation?.use_custom_parameters
      ? !!preparation.visible_list_view_parameters[key]
      : !!source.listParameters[key];
  const espresso = preparation?.style_type === PREPARATION_STYLE_TYPE.ESPRESSO;

  const rows: BrewShareRow[] = [];
  const add = (
    labelKey: string,
    shown: boolean,
    value: string | number | undefined,
    wide = false,
  ) => {
    const text = value === undefined || value === null ? '' : String(value);
    if (shown && text !== '') {
      rows.push({ labelKey, value: text, wide });
    }
  };

  add(
    'BREW_DATA_PREPARATION_METHOD',
    visible('method_of_preparation'),
    preparation?.name,
  );
  add('BREW_DATA_MILL', visible('mill'), source.millName);
  const [quantity, unit] = espresso
    ? [brew.brew_beverage_quantity, brew.brew_beverage_quantity_type]
    : [brew.brew_quantity, brew.brew_quantity_type];
  add(
    'BREW_DATA_IN_OUT_BR',
    true,
    `${source.formatNumber(brew.grind_weight)}\u00a0g / ${source.formatNumber(quantity)}\u00a0${brewQuantityTypeName(unit)} (${texts.ratio})`,
  );
  add('BREW_BEAN_PART_AMOUNTS', true, source.beans?.shares, true);
  add(
    'BREW_DATA_TIME',
    brew.brew_time > 0 && visible('brew_time'),
    texts.brewTime,
  );
  const grindSize = brew.grind_size !== '' && visible('grind_size');
  const millSpeed = brew.mill_speed > 0 && visible('mill_speed');
  const millFeed = brew.mill_feed > 0 && visible('mill_feed');
  add(
    'BREW_DATA_GRIND_SIZE',
    grindSize || millSpeed || millFeed,
    [
      [
        grindSize ? brew.grind_size : '',
        grindSize && source.burrName ? `· ${source.burrName}` : '',
        millSpeed ? `@ ${brew.mill_speed}` : '',
      ]
        .filter((part) => part !== '')
        .join(' '),
      millFeed ? texts.millFeed : '',
    ]
      .filter((part) => part !== '')
      .join(' · '),
  );
  add(
    'BREW_DATA_TDS_EY',
    brew.tds > 0 && brew.brew_beverage_quantity > 0,
    // Empty when the brew cannot work out its yield.
    [brew.tds, Number(texts.extractionYield || NaN)]
      .filter(Number.isFinite)
      .map((value) => `${source.formatNumber(value)}\u00a0%`)
      .join('\u00a0· '),
  );
  add(
    'BREW_DATA_BREW_TEMPERATURE',
    brew.brew_temperature > 0 && visible('brew_temperature'),
    `${source.formatNumber(brew.brew_temperature)}\u00a0°C`,
  );
  add(
    'BREW_DATA_PRESSURE_PROFILE',
    visible('pressure_profile'),
    brew.pressure_profile,
  );
  add(
    'BREW_DATA_BEAN_WEIGHT_IN',
    brew.bean_weight_in > 0 && visible('bean_weight_in'),
    brew.bean_weight_in,
  );
  add(
    'BREW_DATA_MILL_TIMER',
    brew.mill_timer > 0 && visible('mill_timer'),
    brew.mill_timer,
  );
  add(
    'BREW_DATA_VESSEL',
    source.vessel !== undefined && visible('vessel'),
    source.vessel
      ? vesselText(
          source.vessel,
          (grams) => `${source.formatNumber(grams)}\u00a0g`,
        )
      : '',
  );
  add(
    'BREW_DATA_TEMPERATURE_TIME',
    brew.brew_temperature_time > 0 && visible('brew_temperature_time'),
    texts.temperatureTime,
  );
  add(
    'BREW_DATA_COFFEE_BLOOMING_TIME',
    brew.coffee_blooming_time > 0 && visible('coffee_blooming_time'),
    texts.bloomingTime,
  );
  // As on the brew card: espresso only, unless the preparation shows it.
  add(
    'BREW_DATA_COFFEE_FIRST_DRIP_TIME',
    brew.coffee_first_drip_time > 0 &&
      (espresso || !!preparation?.use_custom_parameters) &&
      visible('coffee_first_drip_time'),
    texts.firstDripTime,
  );
  add('BREW_DATA_WATER', brew.water !== '' && visible('water'), texts.water);
  add('BREW_DATA_COFFEE_TYPE', visible('coffee_type'), brew.coffee_type);
  add(
    'BREW_DATA_COFFEE_CONCENTRATION',
    visible('coffee_concentration'),
    brew.coffee_concentration,
  );
  add(
    'BREW_INFORMATION_BEAN_AGE',
    !!source.bean?.roastingDate && visible('bean_age_by_brew_date'),
    texts.beanAge,
  );
  add(
    'BREW_DATA_PREPARATION_METHOD_TOOL',
    visible('method_of_preparation_tool'),
    texts.tools.filter((tool) => tool !== '').join(', '),
    true,
  );
  add('BREW_DATA_FLAVOR', true, texts.flavors.join(', '), true);

  return {
    best: !!brew.best_brew,
    favourite: !!brew.favourite,
    date: texts.date,
    time: texts.time,
    frozen: source.bean?.isFrozen()
      ? 'frozen'
      : source.bean?.isUnfrozen()
        ? 'unfrozen'
        : undefined,
    bean: source.beans?.name ?? source.bean?.name ?? '',
    roaster: source.beans?.roaster ?? source.bean?.roaster ?? '',
    rating: shareCardRating(
      brew.rating,
      visible('rating'),
      source.customRatingMax,
      source.formatNumber,
    ),
    // The device name often carries part of a serial number; the
    // details show it, the picture others see does not.
    imported:
      shownForeignText(
        brewSource(brew.customInformation?.imported)?.app,
        LONGEST_SOURCE,
      ) || undefined,
    rows,
    note: brew.note ?? '',
    noteShown: visible('note'),
  };
}

/** The rating on a share card of a brew or a bean. */
export function shareCardRating(
  rating: number,
  shown: boolean,
  customMax: number | undefined,
  formatNumber: (value: number) => string,
): ShareCardRating | undefined {
  if (!shown || !(rating > 0)) {
    return undefined;
  }
  if (customMax !== undefined) {
    // The number alone tells someone who does not know the scale nothing.
    const number = formatNumber(+rating.toFixed(2));
    return { value: `${number}/${customMax}`, number, max: customMax };
  }
  return { stars: Math.min(SHARE_CARD_MAX_STARS, Math.round(rating * 2) / 2) };
}

/** The rating as a screen reader reads it; empty without a rating. */
export function describeShareCardRating(
  rating: ShareCardRating | undefined,
  t: AppText,
): string {
  if (rating?.stars !== undefined) {
    return t('A11Y.STARS', {
      name: t('BREW_DATA_RATING'),
      rating: rating.stars,
      max: SHARE_CARD_MAX_STARS,
    });
  }
  return rating
    ? t('A11Y.RATING_OF', {
        name: t('BREW_DATA_RATING'),
        rating: rating.number,
        max: rating.max,
      })
    : '';
}

/**
 * The cells of a grid of two columns, a half cell whose neighbour would stay
 * empty (the next one is wide, or there is none) taking the whole width.
 */
export function wideLoneCells<T extends { readonly wide: boolean }>(
  cells: readonly T[],
): T[] {
  let column = 0;
  return cells.map((cell, index) => {
    const next = cells[index + 1];
    const lone = !cell.wide && column === 0 && (!next || next.wide);
    const wide = cell.wide || lone;
    column = wide ? 0 : 1 - column;
    return lone ? { ...cell, wide } : cell;
  });
}

/**
 * The text a screen reader reads for the picture: everything on it, in the
 * order it is shown.
 */
export function describeBrewShareCard(
  card: BrewShareCard,
  shown: {
    readonly note: boolean;
    /** The names of the curves of the graph on the picture; none without. */
    readonly curves: readonly string[];
  },
  t: AppText,
): string {
  const parts = [
    card.best ? t('POPOVER_BEST_BREW') : '',
    card.favourite ? t('POPOVER_BREWS_OPTION_TOGGLE_FAVOURITE') : '',
    `${card.date} ${card.time}`,
    card.frozen === 'frozen'
      ? t('FROZEN_BEANS')
      : card.frozen === 'unfrozen'
        ? t('A11Y.UNFROZEN')
        : '',
    card.roaster ? `${card.bean} (${card.roaster})` : card.bean,
  ];
  parts.push(describeShareCardRating(card.rating, t));
  if (card.imported) {
    parts.push(
      t('TAKEOVER.SHARE_IMAGE_SOURCE_SCREEN_READER', {
        appName: card.imported,
      }),
    );
  }
  for (const row of card.rows) {
    parts.push(`${t(row.labelKey)}: ${row.value}`);
  }
  if (shown.note && card.note !== '') {
    parts.push(`${t('BREW_DATA_NOTES')}: ${card.note}`);
  }
  if (shown.curves.length > 0) {
    parts.push(t('A11Y.HAS_GRAPH_CURVES', { curves: shown.curves.join(', ') }));
  }
  parts.push('BeanConqueror');
  return t('SHARE_CARD.DESCRIPTION', {
    content: parts.filter((part) => part.trim() !== '').join('. '),
  });
}
