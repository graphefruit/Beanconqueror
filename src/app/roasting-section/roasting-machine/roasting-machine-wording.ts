import { computed, inject, Service } from '@angular/core';

import moment from 'moment';

import { IRoastingMachine } from '../../../interfaces/roasting-machine/iRoastingMachine';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { AppClock } from '../../../stores/core/app-clock';
import { countKey } from '../../../stores/core/count-key';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { dayText } from '../../../stores/core/value-text';
import { machineName } from '../../../stores/roasting-machines/roasting-machine-rules';
import {
  RoastStats,
  roastStats,
} from '../../../stores/roasts/roast-history-rules';
import { RoastIndexStore } from '../../../stores/roasts/roast-index.store';

/** A text as shown and as a screen reader says it. */
export interface Worded {
  readonly shown: string;
  readonly said: string;
}

/**
 * The words of the roasting machine screens in the language of the app: the
 * name, the roasts counted as at the green bean, their amount and the day of
 * the last one. Reading the language and the roasts, a computed value that
 * uses them follows their changes.
 */
@Service()
export class RoastingMachineWording {
  private readonly index = inject(RoastIndexStore).index;
  private readonly today = inject(AppClock).today;
  public readonly language = appLanguage();
  public readonly t = appText();

  private readonly formats = computed(() => ({
    date: this.t('PREPARATION_LIST_DATE'),
    withYear: this.t('PREPARATION_LIST_DATE_YEAR'),
  }));

  /** The name, or the words for a machine stored without one. */
  public name(machine: Pick<DeepReadonly<IRoastingMachine>, 'name'>): string {
    return machineName(machine, this.t('ROASTING_MACHINE_UNNAMED'));
  }

  public stats(uuid: string): RoastStats {
    return roastStats(this.index().byMachine.get(uuid) ?? []);
  }

  /** "30 roasts" with the number in the language. */
  public count(count: number): string {
    const text = countKey('ROAST_COUNT', count, this.language());
    return this.t(text.key, { count: this.number(count) });
  }

  /** The day of a stored roast date: "12 Dec", said "12 December"; empty where it cannot be read. */
  public day(date: string): Worded {
    const day = dayText(
      moment(date).unix(),
      this.formats(),
      moment(this.today()),
    );
    return { shown: day.shown, said: day.spoken };
  }

  /** "30 roasts · last 12 Dec"; without a roast that has a date "0 roasts". */
  public subline(stats: RoastStats): { shown: string[]; said: string[] } {
    const count = this.count(stats.count);
    const day = stats.last ? this.day(stats.last) : undefined;
    if (!day?.shown) {
      return { shown: [count], said: [count] };
    }
    return {
      shown: [count, this.t('ROASTING_MACHINE_LAST', { day: day.shown })],
      said: [count, this.t('ROASTING_MACHINE_LAST_SAY', { day: day.said })],
    };
  }

  /**
   * "5,280 g green beans": the summed green bean weight; "–" before the
   * first roast.
   */
  public amount(stats: RoastStats): Worded {
    if (stats.count === 0) {
      return { shown: '–', said: this.t('A11Y.CELL_EMPTY') };
    }
    const grams = this.number(stats.green);
    return {
      shown: this.t('ROASTING_MACHINE_AMOUNT', { grams }),
      said: this.t('ROASTING_MACHINE_AMOUNT_SAY', { grams }),
    };
  }

  /** " · 42 roasts without a machine" after the name of a deleted machine. */
  public withoutMachine(count: number): string {
    if (count === 0) {
      return '';
    }
    const text = countKey(
      'ROASTING_MACHINE_DELETED_ROASTS',
      count,
      this.language(),
    );
    return this.t(text.key, { count: this.number(count) });
  }

  public number(value: number): string {
    return numberText(value, this.language(), { max: 0 });
  }
}
