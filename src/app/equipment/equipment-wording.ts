import { inject, Service } from '@angular/core';

import moment from 'moment';

import { CardAction } from '../../components/ui/card-actions/card-actions.component';
import { CardValue } from '../../components/ui/card-values/card-values.component';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { ActionEntry } from '../../stores/core/action-entry';
import { AppClock } from '../../stores/core/app-clock';
import { countKey } from '../../stores/core/count-key';
import { numberText } from '../../stores/core/number-text';
import {
  DateFormats,
  preparationLastUsed,
  spokenFormats,
  spokenName,
} from '../../stores/preparations/preparation-card-rules';

/** A text as shown and as said. */
export interface SaidText {
  readonly shown: string;
  readonly said: string;
}

/** The keys of an opened card before its "…": Edit, then the main action in red, but not `quiet`. */
export function cardKeys(
  bar: readonly Pick<ActionEntry<string>, 'role' | 'translationKey'>[],
  quiet?: string,
): CardAction[] {
  return bar.map(({ role, translationKey }) => ({
    id: role,
    label: translationKey,
    primary: role !== 'EDIT' && role !== quiet,
  }));
}

/** What a screen reader says after the name of a card, its parts behind each other. */
export function saidAfterName(
  parts: readonly (string | false | undefined)[],
): string {
  const said = spokenName(parts.map((part) => part || undefined));
  return said ? `, ${said}` : '';
}

/**
 * How often and when something was brewed with, in the words of every card of
 * equipment. Reading the language, a computed value that uses it follows a
 * change of the language.
 */
@Service()
export class EquipmentWording {
  public readonly language = appLanguage();
  public readonly t = appText();
  private readonly today = inject(AppClock).today;

  /** "1,312 brews". */
  public brews(count: number): string {
    const text = countKey('PREPARATION_LIST_BREWS', count, this.language());
    return this.t(text.key, { count: this.count(count) });
  }

  /** The brews at their place on a card, which stays free without one. */
  public brewsPlace(count: number): CardValue {
    const number = count > 0 ? this.count(count) : '';
    const label = countKey('EQUIPMENT_CARD_BREWS', count, this.language());
    return {
      key: 'brews',
      label: this.t(label.key),
      shown: number,
      figure: { number, unit: '' },
    };
  }

  /**
   * "today", "yesterday", else the date of unix seconds `at`, said with the
   * month written out; undefined without a brew or for one without a time.
   * `short`, for a place on a card: of another year only month and year are
   * shown.
   */
  public lastUsed(at: number | undefined, short = false): SaidText | undefined {
    const date = this.t('PREPARATION_LIST_DATE');
    const withYear = this.t('PREPARATION_LIST_DATE_YEAR');
    const shown = this.day(at, {
      date,
      withYear: short ? this.t('EQUIPMENT_CARD_DATE_OTHER_YEAR') : withYear,
    });
    const said = this.day(at, spokenFormats({ date, withYear }));
    return shown && said ? { shown, said } : undefined;
  }

  private day(at: number | undefined, formats: DateFormats) {
    return preparationLastUsed(
      at,
      (key) => this.t(key),
      formats,
      moment(this.today()),
    );
  }

  private count(count: number): string {
    return numberText(count, this.language(), { max: 0 });
  }
}
