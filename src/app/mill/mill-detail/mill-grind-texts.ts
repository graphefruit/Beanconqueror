import moment from 'moment';

import { AppText } from '../../../interfaces/i18n/appText';
import { Sentence, sentenceOf } from '../../../interfaces/i18n/sentence';
import { IGrindScale } from '../../../interfaces/mill/iMill';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { grindUnitOf } from '../../../stores/brews/field-view-rules';
import { countKey } from '../../../stores/core/count-key';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  formatGrind,
  grindRangeEnds,
  hearGrind,
  shownGrind,
} from '../../../stores/mills/grind-scale';
import { BestBrew, GrindStatRow } from '../../../stores/mills/grind-stats';
import { grindPart, isLongGrind } from '../../../stores/mills/mill-card-rules';
import { ratingDisplay } from '../../../stores/settings/settings-view-rules';

/** A row of the statistics as shown and as said. */
export interface StatLine {
  readonly key: string;
  readonly row: GrindStatRow;
  readonly bean: string;
  /** Empty without a grind size. */
  readonly last: Sentence;
  /** It is a text that needs the width of the row. */
  readonly isWordy: boolean;
  readonly brews: string;
  /** "30–33" and "mostly 32", each kept on its line; empty without any grind size. */
  readonly range: readonly string[];
  readonly best: string;
  readonly said: string;
}

/** One of the best brews of a grinder as shown and as said. */
export interface BestLine {
  readonly key: string;
  readonly bean: string;
  readonly isTrophy: boolean;
  readonly sub: string;
  readonly grind: string;
  /** It is a text that needs the width of the row. */
  readonly isWordy: boolean;
  readonly unit: string;
  /** "★ 4.5"; empty without a rating. */
  readonly rating: string;
  readonly said: string;
}

/** What the texts of the grind statistics are made with. */
interface GrindWords {
  readonly t: AppText;
  readonly language: string;
  readonly settings: Pick<
    DeepReadonly<ISettings>,
    'brew_rating' | 'brew_rating_steps' | 'date_format'
  >;
  readonly scale: IGrindScale;
  readonly beans: ReadonlyMap<string, { readonly name: string }>;
  /** The names of the preparations by their uuid. */
  readonly preparations: ReadonlyMap<string, string>;
}

/** The rows of the grind statistics of a grinder in words, as shown and as said. */
export class GrindTexts {
  public constructor(private readonly words: GrindWords) {}

  /** One of the best brews. */
  public best(brew: BestBrew): BestLine {
    const { scale } = this.words;
    const bean = this.beanName(brew.bean);
    const preparation = this.preparationName(brew.preparation);
    const date = moment.unix(brew.at).format(this.words.settings.date_format);
    const rating = this.rating(brew.rating);
    const grind = this.grindOf(brew, scale);
    return {
      key: brew.uuid,
      bean,
      isTrophy: brew.trophy,
      sub: `${preparation} · ${date}`,
      grind: grind.shown,
      isWordy: isLongGrind(grind.shown),
      unit:
        (brew.grind !== undefined &&
          grindUnitOf(brew.grindText, {
            t: this.words.t,
            grindScale: scale,
          })) ||
        '',
      rating: rating ? `${rating.stars ? '★ ' : ''}${rating.text}` : '',
      said: [
        bean,
        preparation,
        date,
        brew.trophy ? this.words.t('MILL_BEST_SAY_TROPHY') : '',
        this.words.t('MILL_GRIND_SIZE_SAY', { grind: grind.said }),
        rating?.said ?? '',
      ]
        .filter((part) => part !== '')
        .join(', '),
    };
  }

  /** A row; `burr` names its burrs where the grinder has several. */
  public row(row: GrindStatRow, burr: string | undefined): StatLine {
    const { scale } = this.words;
    const bean = this.beanName(row.bean);
    const preparation = this.preparationName(row.preparation);
    const last = this.lastOf(row, scale);
    const range = this.rangeOf(row, scale);
    const best = this.bestOf(row, scale);
    const said = [
      bean,
      preparation,
      burr ? this.words.t('MILL_STATS_SAY_BURR', { name: burr }) : '',
      this.counted('MILL_CARD_SAY_BREWS', row.brews),
      last?.said ?? '',
      range.said,
      best?.said ?? '',
      this.words.t('MILL_STATS_SAY_OPEN'),
    ];
    return {
      key: `${row.bean}\u0000${row.preparation}`,
      row,
      bean,
      last: last?.shown ?? '',
      isWordy: last?.isLong ?? false,
      brews: `${preparation} · ${this.number(row.brews)}×`,
      range: range.shown,
      best: best?.shown ?? '',
      said: said.filter((part) => part !== '').join(', '),
    };
  }

  /** "last 14.5", shown and said; undefined where none was entered. */
  private lastOf(
    { last }: GrindStatRow,
    scale: IGrindScale,
  ): { shown: Sentence; said: string; isLong: boolean } | undefined {
    if (!last) {
      return undefined;
    }
    const shown = shownGrind(last.text, scale, this.words.language);
    const said =
      last.grind === undefined ? shown : this.heard(last.grind, scale);
    return {
      shown: sentenceOf(this.words.t, 'MILL_DETAIL_LAST', {
        grind: grindPart(shown),
      }),
      said: this.words.t('MILL_DETAIL_LAST', { grind: said }),
      isLong: isLongGrind(shown),
    };
  }

  /**
   * "30–33, mostly 32", shown and said; the most used setting only of several
   * and where it is not the last one.
   */
  private rangeOf(
    { min, max, mostFrequent, last }: GrindStatRow,
    scale: IGrindScale,
  ): { shown: string[]; said: string } {
    if (min === undefined || max === undefined || mostFrequent === undefined) {
      if (!last) {
        return { shown: [], said: '' };
      }
      const text = this.words.t('MILL_STATS_ONLY_TEXT');
      return { shown: [text], said: text };
    }
    const ends = grindRangeEnds(min, max, scale, this.words.language);
    const shown = [ends.join('–')];
    // "22 to 25 clicks": the unit once, with the second value.
    const said = [
      ends.length === 1
        ? this.heard(max, scale)
        : this.words.t('MILL_STATS_SAY_RANGE', {
            min: ends[0],
            max: this.heard(max, scale),
          }),
    ];
    if (ends.length > 1 && mostFrequent !== last?.grind) {
      shown.push(
        this.words.t('MILL_STATS_MOST', {
          value: this.grind(mostFrequent, scale),
        }),
      );
      said.push(
        this.words.t('MILL_STATS_SAY_MOST', {
          value: this.heard(mostFrequent, scale),
        }),
      );
    }
    return { shown, said: said.join(', ') };
  }

  /** The best brew of a row, shown and said; undefined without a rating. */
  private bestOf(
    row: GrindStatRow,
    scale: IGrindScale,
  ): { shown: string; said: string } | undefined {
    const best = row.best;
    const rating = best ? this.rating(best.rating) : undefined;
    if (!best || !rating) {
      return undefined;
    }
    const grind = this.grindOf(best, scale);
    return {
      shown: this.words.t('MILL_STATS_BEST', {
        rating: `${rating.stars ? '★ ' : ''}${rating.text}`,
        grind: grind.shown,
      }),
      said: this.words.t('MILL_STATS_SAY_BEST', {
        rating: rating.said,
        grind: grind.said,
      }),
    };
  }

  private grindOf(
    brew: BestBrew,
    scale: IGrindScale,
  ): { shown: string; said: string } {
    if (brew.grind === undefined) {
      return { shown: brew.grindText || '–', said: brew.grindText || '–' };
    }
    return {
      shown: this.grind(brew.grind, scale),
      said: this.heard(brew.grind, scale),
    };
  }

  /** Undefined without a rating. */
  private rating(
    value: number,
  ): { text: string; stars: boolean; said: string } | undefined {
    const { brew_rating, brew_rating_steps } = this.words.settings;
    const shown = ratingDisplay(
      value,
      brew_rating,
      brew_rating_steps,
      this.words.language,
    );
    if (shown.empty) {
      return undefined;
    }
    // Said with the digits it is shown with.
    const number = shown.number;
    return {
      text: shown.text,
      stars: shown.stars,
      said: shown.stars
        ? this.words.t('MILL_STATS_SAY_STARS', { value: number })
        : this.words.t('MILL_STATS_SAY_POINTS', {
            value: number,
            max: this.number(brew_rating),
          }),
    };
  }

  private grind(value: number, scale: IGrindScale): string {
    return formatGrind(value, scale, this.words.language);
  }

  private heard(value: number, scale: IGrindScale): string {
    const said = hearGrind(value, scale, this.words.language);
    return this.words.t(said.key, said.params);
  }

  /** The plural form of `prefix` for `count`. */
  public counted(
    prefix: string,
    count: number,
    params: Record<string, string> = {},
  ): string {
    const { key } = countKey(prefix, count, this.words.language);
    return this.words.t(key, { ...params, count: this.number(count) });
  }

  public number(value: number): string {
    return numberText(value, this.words.language, { max: 0 });
  }

  public beanName(uuid: string): string {
    return (
      this.words.beans.get(uuid)?.name || this.words.t('MILL_STATS_UNKNOWN')
    );
  }

  public preparationName(uuid: string): string {
    return (
      this.words.preparations.get(uuid) || this.words.t('MILL_STATS_UNKNOWN')
    );
  }
}
