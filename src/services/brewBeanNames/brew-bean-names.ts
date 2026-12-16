import { inject, Injector, Service } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { Brew } from '../../classes/brew/brew';
import {
  BrewBeanNameTexts,
  BrewBeansView,
  brewBeansView,
  NamedBean,
  PartTitle,
  partTitles,
  singleBeanView,
} from '../../stores/brews/brew-bean-names';
import { BrewBeanPart, hasBeanParts } from '../../stores/brews/brew-bean-rules';
import { numberText } from '../../stores/core/number-text';
import { UISettingsStorage } from '../uiSettingsStorage';

/** Grams as the brew card shows them, e.g. "9 g". */
function gramsText(grams: number, language: string): string {
  return `${numberText(grams, language, { max: 2 })} g`;
}

/**
 * The names and shares of the beans of a brew, in the language and formats
 * of the app. A single bean is read as the brew reads it, as before.
 */
@Service()
export class BrewBeanNames {
  private readonly translate = inject(TranslateService);
  // Only beans of the same name need the date format.
  private readonly injector = inject(Injector);

  /**
   * The names of the beans of `brew`; `texts` from `textsOf` where a
   * `computed()` reads them, so it follows only the parts it needs.
   */
  public view(brew: Brew, texts?: BrewBeanNameTexts): BrewBeansView {
    if (!hasBeanParts(brew)) {
      return singleBeanView(brew.getBean());
    }
    return brewBeansView(
      brew,
      (_uuid) => brew.storedBean(_uuid),
      texts ?? this.texts(),
    );
  }

  /** The names of the parts a brew form edits. */
  public partTitles(
    parts: readonly BrewBeanPart[],
    beanOf: (_uuid: string) => NamedBean | undefined,
  ): PartTitle[] {
    return partTitles(parts, beanOf, this.texts());
  }

  private texts(): BrewBeanNameTexts {
    return this.textsOf(
      (_key, _params) => this.translate.instant(_key, _params) as string,
      this.injector.get(UISettingsStorage).getSettings().date_format,
      this.translate.getCurrentLang() ?? 'en',
    );
  }

  /** The words of the names with the date format and the language given. */
  public textsOf(
    t: (key: string, params?: Record<string, unknown>) => string,
    dateFormat: string,
    language: string,
  ): BrewBeanNameTexts {
    return {
      none: () => t('BREW_BEAN_PART_NONE'),
      numbered: (_number) => t('BREW_BEAN_PART_NUMBER', { number: _number }),
      date: (_date) => moment(_date).format(dateFormat),
      andMore: (_bean, _count) =>
        t('BREW_BEANS_AND_MORE', { bean: _bean, count: _count }),
      grams: (_grams) => gramsText(_grams, language),
    };
  }

  /** Grams as the brew card shows them, e.g. "9 g". */
  public grams(grams: number): string {
    return gramsText(grams, this.translate.getCurrentLang() ?? 'en');
  }
}
