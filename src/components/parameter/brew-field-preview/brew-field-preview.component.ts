import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import {
  aroundBlocks,
  BREW_FORM_FIELDS,
  BrewFieldKey,
  brewFieldLayout,
} from '../../../brew-session/rules/brewFieldLayout';
import { OrderBrewParameter } from '../../../classes/parameter/orderBrewParameter';
import { Preparation } from '../../../classes/preparation/preparation';
import {
  BrewOrderField,
  isBrewOrderField,
} from '../../../stores/brews/brew-field-order-rules';
import { brewFieldPrefilled } from '../../../stores/brews/brew-field-summary-rules';

/** Example values of preset fields; the others are empty, as in a new brew. */
const EXAMPLES: Partial<Record<BrewOrderField, string>> = {
  grind_size: '24',
  grind_weight: '15 g',
  bean_weight_in: '15 g',
  brew_quantity: '250 g',
  brew_temperature: '94 °C',
  mill_speed: '800 rpm',
  mill_timer: '12 s',
  brew_time: '2:30',
  coffee_blooming_time: '0:30',
  coffee_first_drip_time: '0:08',
  brew_beverage_quantity: '36 g',
};

const LABELS = new OrderBrewParameter();

/** Names of the entries of the form that are no fields of their own. */
const CALCULATED: Partial<Record<BrewFieldKey, string>> = {
  calculated_coffee_brew_time: 'BREW_DATA_CALCULATED_COFFEE_BREW_TIME',
  calculated_extraction_yield: 'BREW_DATA_CALCULATED_EXTRACTION_YIELD',
};

interface PreviewField {
  readonly key: BrewFieldKey;
  readonly label: string;
  /** An example value, or "–" like an empty field. */
  readonly value: string;
  readonly empty: boolean;
  readonly prefilled: boolean;
}

/**
 * How the brew form of a method looks with its fields: the switched-on
 * fields in their order with example values, read only, the blocks of
 * machine and devices at their place before the first measured field.
 */
@Component({
  selector: 'brew-field-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, NgTemplateOutlet],
  templateUrl: './brew-field-preview.component.html',
  styleUrl: './brew-field-preview.component.scss',
})
export class BrewFieldPreviewComponent {
  private readonly translate = inject(TranslateService);

  public readonly data = input.required<Preparation>();
  /** Changes with every change of the method, which keeps the same object. */
  public readonly version = input(0);

  protected readonly fields = computed(() => {
    this.version();
    const data = this.data();
    const layout = brewFieldLayout(BREW_FORM_FIELDS, data, {
      ...data,
      use_custom_parameters: true,
    });
    const shown = (keys: readonly BrewFieldKey[]) =>
      keys.map((key) => this.field(key, data));
    const { before, after } = aroundBlocks(layout);
    return {
      before: shown(before),
      after: shown(after),
      blocks: layout.includes('blocks'),
    };
  });
  protected readonly prefilled = computed(
    () =>
      [...this.fields().before, ...this.fields().after].filter(
        (field) => field.prefilled,
      ).length,
  );

  private field(key: BrewFieldKey, data: Preparation): PreviewField {
    const prefilled = isBrewOrderField(key) && brewFieldPrefilled(data, key);
    const example = prefilled ? EXAMPLES[key] : undefined;
    return {
      key,
      label: this.t(
        isBrewOrderField(key) ? LABELS.getLabel(key) : (CALCULATED[key] ?? key),
      ),
      value: example ?? '–',
      empty: example === undefined,
      prefilled,
    };
  }

  private t(key: string): string {
    return this.translate.instant(key) as string;
  }
}
