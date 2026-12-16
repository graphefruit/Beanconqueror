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

/**
 * The names and shares of the beans of a brew, in the language and formats
 * of the app. A single bean is read as the brew reads it, as before.
 */
@Service()
export class BrewBeanNames {
  private readonly translate = inject(TranslateService);
  // Only beans of the same name need the date format.
  private readonly injector = inject(Injector);

  public view(brew: Brew): BrewBeansView {
    if (!hasBeanParts(brew)) {
      return singleBeanView(brew.getBean());
    }
    return brewBeansView(brew, (_uuid) => brew.storedBean(_uuid), this.texts());
  }

  /** The names of the parts a brew form edits. */
  public partTitles(
    parts: readonly BrewBeanPart[],
    beanOf: (_uuid: string) => NamedBean | undefined,
  ): PartTitle[] {
    return partTitles(parts, beanOf, this.texts());
  }

  private texts(): BrewBeanNameTexts {
    const t = (_key: string, _params?: object): string =>
      this.translate.instant(_key, _params) as string;
    return {
      none: () => t('BREW_BEAN_PART_NONE'),
      numbered: (_number) => t('BREW_BEAN_PART_NUMBER', { number: _number }),
      date: (_date) =>
        moment(_date).format(
          this.injector.get(UISettingsStorage).getSettings().date_format,
        ),
      andMore: (_bean, _count) =>
        t('BREW_BEANS_AND_MORE', { bean: _bean, count: _count }),
      grams: (_grams) => this.grams(_grams),
    };
  }

  /** Grams as the brew card shows them, e.g. "9 g". */
  public grams(grams: number): string {
    const language = this.translate.getCurrentLang() ?? 'en';
    return `${numberText(grams, language, { max: 2 })} g`;
  }
}
