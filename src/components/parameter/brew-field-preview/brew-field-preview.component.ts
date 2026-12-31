import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import {
  aroundBlockGroups,
  BREW_FORM_FIELDS,
  BrewFieldGroup,
  brewFieldGroups,
  BrewFieldKey,
  brewFieldLayout,
} from '../../../brew-session/rules/brewFieldLayout';
import { OrderBrewParameter } from '../../../classes/parameter/orderBrewParameter';
import { Preparation } from '../../../classes/preparation/preparation';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { isBrewOrderField } from '../../../stores/brews/brew-field-order-rules';
import { TakeOver } from '../../../stores/brews/brew-takeover-rules';
import { hasPreparationDevice } from '../../../stores/brews/brew-visibility-rules';
import { exampleSaid, fieldExample, presetText } from '../brew-field-examples';
import { CustomParameters, injectTakeOver } from '../custom-parameter-editor';

const LABELS = new OrderBrewParameter();

/** Names of the entries of the form that are no fields of their own. */
const CALCULATED: Partial<Record<BrewFieldKey, string>> = {
  calculated_coffee_brew_time: 'BREW_DATA_CALCULATED_COFFEE_BREW_TIME',
  calculated_extraction_yield: 'BREW_DATA_CALCULATED_EXTRACTION_YIELD',
  brew_ratio: 'BREW_INFORMATION_BREW_RATIO',
};

interface PreviewField {
  readonly key: BrewFieldKey;
  readonly label: string;
  /** An example value, or "–" like an empty field. */
  readonly value: string;
  readonly empty: boolean;
  readonly prefilled: boolean;
  /** "Grind size: 24 clicks, preset", "Time: empty". */
  readonly say: string;
}

/**
 * How the brew form of a method looks with its fields: the switched-on
 * fields in their order with example values, read only, the blocks of
 * machine and devices at their place before the first measured field.
 */
@Component({
  selector: 'app-brew-field-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, NgTemplateOutlet],
  templateUrl: './brew-field-preview.component.html',
  styleUrl: './brew-field-preview.component.scss',
})
export class BrewFieldPreviewComponent {
  private readonly language = appLanguage();
  private readonly t = appText();
  private readonly takeOverOf = injectTakeOver();

  /** A method, or the template, which belongs to no method. */
  public readonly data = input.required<CustomParameters>();
  /** Changes with every change of the method, which keeps the same object. */
  public readonly version = input(0);

  /** The method, or "Template". */
  protected readonly name = computed(() => {
    this.version();
    const data = this.data();
    return data instanceof Preparation ? data.name : this.t('FIELDS_TEMPLATE');
  });

  protected readonly fields = computed(() => {
    this.version();
    const data = this.data();
    const layout = brewFieldLayout(BREW_FORM_FIELDS, data, {
      ...data,
      // The template is the form of filter and espresso alike.
      use_custom_parameters:
        !(data instanceof Preparation) || data.use_custom_parameters,
      style_type:
        data instanceof Preparation
          ? data.style_type
          : PREPARATION_STYLE_TYPE.POUR_OVER,
    });
    const takes = this.takeOverOf(data);
    const cards = (groups: readonly BrewFieldGroup[]) =>
      groups.map((group) => ({
        grid: group.kind === 'grid',
        fields: group.keys.map((key) => this.field(key, data, takes)),
      }));
    const { before, after } = aroundBlockGroups(brewFieldGroups(layout));
    return {
      before: cards(before),
      after: cards(after),
      blocks: layout.includes('blocks'),
    };
  });
  /**
   * The blocks of the form that are no fields: "Machine · Devices" with a
   * machine, else the devices alone, as the form shows them.
   */
  protected readonly blocks = computed(() => {
    this.version();
    const devices = this.t('PREPARATION_MACHINE_DEVICES');
    const data = this.data();
    const machine =
      data instanceof Preparation
        ? data.connectedPreparationDevice?.type
        : undefined;
    return machine && hasPreparationDevice(machine)
      ? `${this.t('PREPARATION_FORM_MACHINE')} · ${devices}`
      : devices;
  });
  /** "Preset as in the last brew · 5 fields", or nothing. */
  protected readonly source = computed(() => {
    const count = [...this.fields().before, ...this.fields().after]
      .flatMap((card) => card.fields)
      .filter((field) => field.prefilled).length;
    return presetText(count, this.language(), this.t);
  });

  private field(
    key: BrewFieldKey,
    data: CustomParameters,
    takes: TakeOver,
  ): PreviewField {
    const example = fieldExample(key, data, takes, this.language(), this.t);
    const label = this.t(
      isBrewOrderField(key) ? LABELS.getLabel(key) : (CALCULATED[key] ?? key),
    );
    return {
      key,
      label,
      value: example.value || '–',
      empty: !example.value,
      prefilled: example.isPreset,
      say: exampleSaid(label, example, this.t),
    };
  }
}
