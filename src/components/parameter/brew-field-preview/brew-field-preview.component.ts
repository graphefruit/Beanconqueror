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
  aroundBlockGroups,
  BREW_FORM_FIELDS,
  BrewFieldGroup,
  brewFieldGroups,
  BrewFieldKey,
  brewFieldLayout,
} from '../../../brew-session/rules/brewFieldLayout';
import { OrderBrewParameter } from '../../../classes/parameter/orderBrewParameter';
import { Preparation } from '../../../classes/preparation/preparation';
import {
  BrewOrderField,
  isBrewOrderField,
} from '../../../stores/brews/brew-field-order-rules';
import {
  brewFieldPrefilled,
  BrewFieldSets,
} from '../../../stores/brews/brew-field-summary-rules';
import { hasPreparationDevice } from '../../../stores/brews/brew-visibility-rules';
import { numberText } from '../../../stores/core/number-text';
import { pluralKey } from '../../../stores/core/plural-key';
import { DeepReadonly } from '../../../stores/core/read-only';

/**
 * Example values of preset fields, as the concept shows them; the others are
 * empty, as in a new brew. A key in capitals is translated, `{{value}}` too.
 */
const EXAMPLES: Readonly<
  Record<
    Exclude<
      BrewOrderField,
      'method_of_preparation' | 'set_custom_brew_time' | 'attachments'
    >,
    string | Example
  >
> = {
  bean_type: 'Kiambu AA',
  bean_weight_in: '15 g',
  mill: 'Comandante C40',
  grind_size: { key: 'MILL_GRIND_SAY_CLICKS', value: 24 },
  mill_timer: '12 s',
  mill_speed: { value: 800, unit: 'MILL_SPEED_UNIT' },
  method_of_preparation_tool: 'Cafec Abaca 02',
  pressure_profile: { key: 'PREPARATION_FIELDS_PREVIEW_SAMPLE_PROFILE' },
  grind_weight: '15 g',
  brew_quantity: '250 g',
  brew_temperature: '94 °C',
  water: 'Volvic',
  vessel: { key: 'PREPARATION_FIELDS_PREVIEW_SAMPLE_VESSEL' },
  coffee_type: { key: 'PREPARATION_FIELDS_PREVIEW_SAMPLE_COFFEE_TYPE' },
  coffee_concentration: '1:16',
  brew_time: '2:30',
  coffee_blooming_time: '0:30',
  coffee_first_drip_time: '0:08',
  brew_temperature_time: '0:45',
  brew_beverage_quantity: '230 g',
  tds: { key: 'PREPARATION_FIELDS_PREVIEW_SAMPLE_TDS' },
  rating: '4',
  note: { key: 'PREPARATION_FIELDS_PREVIEW_SAMPLE_NOTE' },
};

/** A translated example, or a value with a translated unit. */
type Example =
  | { readonly key: string; readonly value?: number }
  | { readonly value: number; readonly unit: string };

const LABELS = new OrderBrewParameter();

/** Names of the entries of the form that are no fields of their own. */
const CALCULATED: Partial<Record<BrewFieldKey, string>> = {
  calculated_coffee_brew_time: 'BREW_DATA_CALCULATED_COFFEE_BREW_TIME',
  calculated_extraction_yield: 'BREW_DATA_CALCULATED_EXTRACTION_YIELD',
  brew_ratio: 'BREW_INFORMATION_BREW_RATIO',
};

/** The brew ratio of the example ground coffee and water (15 g, 250 g). */
const EXAMPLE_RATIO = 250 / 15;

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
  private readonly translate = inject(TranslateService);

  public readonly data = input.required<Preparation>();
  /** Changes with every change of the method, which keeps the same object. */
  public readonly version = input(0);
  /** The settings, whose fields a method without its own follows. */
  public readonly template = input<DeepReadonly<BrewFieldSets>>();

  /** Whether the preview shows the template's fields, as the brew form does. */
  protected readonly fromTemplate = computed(
    () => !this.data().use_custom_parameters && !!this.template(),
  );

  protected readonly fields = computed(() => {
    this.version();
    const data = this.data();
    const template = this.template();
    const sets = this.fromTemplate() && template ? template : data;
    const layout =
      sets === data
        ? brewFieldLayout(BREW_FORM_FIELDS, data, {
            ...data,
            use_custom_parameters: true,
          })
        : brewFieldLayout(BREW_FORM_FIELDS, sets, data);
    const cards = (groups: readonly BrewFieldGroup[]) =>
      groups.map((group) => ({
        grid: group.kind === 'grid',
        fields: group.keys.map((key) => this.field(key, data, sets)),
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
    const machine = this.data().connectedPreparationDevice?.type;
    return machine && hasPreparationDevice(machine)
      ? `${this.t('PREPARATION_FORM_MACHINE')} · ${devices}`
      : devices;
  });
  /** "Preset as in the last brew · 5 fields", or nothing. */
  protected readonly source = computed(() => {
    const count = [...this.fields().before, ...this.fields().after]
      .flatMap((card) => card.fields)
      .filter((field) => field.prefilled).length;
    return count === 0
      ? ''
      : this.t(
          pluralKey(
            'PREPARATION_FIELDS_PREVIEW_SOURCE',
            count,
            this.translate.getCurrentLang() ?? 'en',
          ),
          { count },
        );
  });

  private field(
    key: BrewFieldKey,
    data: Preparation,
    sets: DeepReadonly<BrewFieldSets>,
  ): PreviewField {
    const prefilled = isBrewOrderField(key) && brewFieldPrefilled(sets, key);
    const label = this.t(
      isBrewOrderField(key) ? LABELS.getLabel(key) : (CALCULATED[key] ?? key),
    );
    const value =
      key === 'method_of_preparation'
        ? data.name
        : key === 'brew_ratio'
          ? this.exampleRatio(sets)
          : prefilled
            ? this.example(key)
            : '';
    return {
      key,
      label,
      value: value || '–',
      empty: !value,
      prefilled,
      say: `${label}: ${
        value
          ? [
              value,
              ...(prefilled ? [this.t('PREPARATION_FIELDS_PREFILLED')] : []),
            ].join(', ')
          : this.t('PREPARATION_FIELDS_PREVIEW_EMPTY')
      }`,
    };
  }

  /** "1:16,7" when the examples of ground coffee and water are preset. */
  private exampleRatio(sets: DeepReadonly<BrewFieldSets>): string {
    if (
      !brewFieldPrefilled(sets, 'grind_weight') ||
      !brewFieldPrefilled(sets, 'brew_quantity')
    ) {
      return '';
    }
    const ratio = numberText(
      EXAMPLE_RATIO,
      this.translate.getCurrentLang() ?? 'en',
      { max: 1 },
    );
    return `1:${ratio}`;
  }

  private example(key: BrewOrderField): string {
    const example: string | Example | undefined =
      EXAMPLES[key as keyof typeof EXAMPLES];
    if (example === undefined) {
      return '';
    }
    if (typeof example === 'string') {
      return example;
    }
    return 'unit' in example
      ? `${example.value} ${this.t(example.unit)}`
      : this.t(example.key, { value: example.value });
  }

  private t(key: string, params?: object): string {
    return this.translate.instant(key, params) as string;
  }
}
