import { Preparation } from '../../classes/preparation/preparation';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import type { AppText } from '../../interfaces/i18n/appText';
import {
  BrewOrderField,
  isBrewOrderField,
} from '../../stores/brews/brew-field-order-rules';
import { brewFieldInForm } from '../../stores/brews/brew-field-summary-rules';
import type { TakeOver } from '../../stores/brews/brew-takeover-rules';
import { numberText } from '../../stores/core/number-text';
import { pluralKey } from '../../stores/core/plural-key';
import { asShown, figureText, ValueText } from '../../stores/core/value-text';
import type { CustomParameters } from './custom-parameter-editor';

const EXAMPLE_GRAMS = {
  grind_weight: 15,
  brew_quantity: 250,
  brew_beverage_quantity: 230,
} as const;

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
  grind_weight: `${EXAMPLE_GRAMS.grind_weight} g`,
  brew_quantity: `${EXAMPLE_GRAMS.brew_quantity} g`,
  brew_temperature: '94 °C',
  water: 'Volvic',
  vessel: { key: 'PREPARATION_FIELDS_PREVIEW_SAMPLE_VESSEL' },
  coffee_type: { key: 'PREPARATION_FIELDS_PREVIEW_SAMPLE_COFFEE_TYPE' },
  coffee_concentration: '1:16',
  brew_time: '2:30',
  coffee_blooming_time: '0:30',
  coffee_first_drip_time: '0:08',
  brew_temperature_time: '0:45',
  brew_beverage_quantity: `${EXAMPLE_GRAMS.brew_beverage_quantity} g`,
  tds: { key: 'PREPARATION_FIELDS_PREVIEW_SAMPLE_TDS' },
  rating: '4',
  note: { key: 'PREPARATION_FIELDS_PREVIEW_SAMPLE_NOTE' },
};

/** A translated example, or a value with a translated unit. */
type Example =
  | { readonly key: string; readonly value?: number }
  | { readonly value: number; readonly unit: string };

/** What a field holds in the preview of a form. */
export interface FieldExample {
  /** '' for an empty field, as in a new brew. */
  readonly value: string;
  /** Taken over from the last brew. */
  readonly isPreset: boolean;
}

/**
 * @param data the method whose form it is, or the template, which belongs to no method
 * @param takes what a new brew takes over in it
 */
export function fieldExample(
  key: string,
  data: CustomParameters,
  takes: Pick<TakeOver, 'fresh'>,
  language: string,
  t: AppText,
): FieldExample {
  if (key === 'method_of_preparation') {
    const value = data instanceof Preparation ? data.name : '';
    return { value, isPreset: false };
  }
  if (key === 'brew_ratio') {
    return { value: exampleRatio(data, takes, language), isPreset: false };
  }
  return isBrewOrderField(key) && takes.fresh.includes(key)
    ? { value: exampleText(key, t), isPreset: true }
    : { value: '', isPreset: false };
}

/** "Grind size: 24 clicks, preset", "Time: empty". */
export function exampleSaid(
  name: string,
  { value, isPreset }: FieldExample,
  t: AppText,
): string {
  const said = value
    ? [value, ...(isPreset ? [t('PREPARATION_FIELDS_PREFILLED')] : [])]
    : [t('PREPARATION_FIELDS_PREVIEW_EMPTY')];
  return `${name}: ${said.join(', ')}`;
}

/** "Preset as in the last brew · 5 fields"; '' for none. */
export function presetText(
  count: number,
  language: string,
  t: AppText,
): string {
  return count === 0
    ? ''
    : t(pluralKey('PREPARATION_FIELDS_PREVIEW_SOURCE', count, language), {
        count,
      });
}

/**
 * "1:16.7" when the examples it is made of are preset: ground coffee and
 * water, or the beverage of a brew that has no field for the water.
 */
function exampleRatio(
  data: CustomParameters,
  { fresh }: Pick<TakeOver, 'fresh'>,
  language: string,
): string {
  const isEspresso =
    data instanceof Preparation &&
    data.style_type === PREPARATION_STYLE_TYPE.ESPRESSO;
  const amount = brewFieldInForm(data, 'brew_quantity', isEspresso)
    ? 'brew_quantity'
    : 'brew_beverage_quantity';
  if (!fresh.includes('grind_weight') || !fresh.includes(amount)) {
    return '';
  }
  const ratio = EXAMPLE_GRAMS[amount] / EXAMPLE_GRAMS.grind_weight;
  return `1:${numberText(ratio, language, { max: 1 })}`;
}

/** The example value of a field as a value of a card: a number with its unit as such. */
export function exampleValue(
  key: BrewOrderField,
  t: AppText,
): ValueText | undefined {
  const example: string | Example | undefined =
    EXAMPLES[key as keyof typeof EXAMPLES];
  return typeof example === 'object' && 'unit' in example
    ? figureText(String(example.value), t(example.unit))
    : asShown(exampleText(key, t));
}

/** The example value of a field, as the previews show it; '' for none. */
function exampleText(key: BrewOrderField, t: AppText): string {
  const example: string | Example | undefined =
    EXAMPLES[key as keyof typeof EXAMPLES];
  if (example === undefined) {
    return '';
  }
  if (typeof example === 'string') {
    return example;
  }
  return 'unit' in example
    ? `${example.value} ${t(example.unit)}`
    : t(example.key, { value: example.value });
}
