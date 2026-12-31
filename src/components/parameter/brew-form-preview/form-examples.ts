import type { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import type { AppText } from '../../../interfaces/i18n/appText';
import {
  EMPTY_VALUES,
  type DraftValues,
} from '../../../stores/brews/brew-draft';
import { workedOut } from '../../../stores/brews/brew-entry-save-rules';
import {
  BREW_FIELDS,
  type BrewFieldKey,
} from '../../../stores/brews/brew-fields';
import type { TakeOver } from '../../../stores/brews/brew-takeover-rules';
import {
  isTypedField,
  readField,
  type FieldWriting,
} from '../../../stores/brews/field-text-rules';
import {
  computedText,
  isComputed,
} from '../../../stores/brews/field-view-rules';
import { clockText } from '../../../stores/core/clock-text';
import { grindScaleOf } from '../../../stores/mills/grind-scale';
import { fieldExample, type FieldExample } from '../brew-field-examples';
import type { CustomParameters } from '../custom-parameter-editor';

type ExampleOf = (key: BrewFieldKey) => FieldExample;

export interface PreviewedForm {
  readonly data: CustomParameters;
  /** What a new brew takes over in it. */
  readonly takes: Pick<TakeOver, 'inForm' | 'fresh'>;
  readonly style: PREPARATION_STYLE_TYPE;
  /** Those that a brew has with the method, see `shownFields()`. */
  readonly fields: readonly BrewFieldKey[];
  readonly language: string;
  readonly t: AppText;
}

/** What a brew holds once the examples are typed into its form. */
function valuesOf(
  fields: readonly BrewFieldKey[],
  exampleOf: ExampleOf,
  writing: FieldWriting,
): Readonly<DraftValues> {
  return fields.filter(isTypedField).reduce((values, field) => {
    const content = readField(field, exampleOf(field).value, writing);
    return content === 'emptied' ? values : { ...values, ...content };
  }, EMPTY_VALUES);
}

/** The name of a field has no unit in this form, and seconds stand as on a clock. */
function asInForm(key: BrewFieldKey, example: string): string {
  const { kind, unit } = BREW_FIELDS[key];
  if (example && (isComputed(key) || unit === '%')) {
    return unit ? `${example} ${unit}` : example;
  }
  return kind === 'clock' && example.endsWith(' s')
    ? clockText(parseInt(example, 10))
    : example;
}

/**
 * The examples as the form that is built anew shows them, with what it works out of those that
 * a brew takes over: by the rules of the form, so there is nothing where the form has nothing.
 */
export function formExamples({
  data,
  takes,
  style,
  fields,
  language,
  t,
}: PreviewedForm): ExampleOf {
  const writing: FieldWriting = {
    language,
    msDigits: 0,
    grindScale: grindScaleOf(undefined),
    grindAsNumber: false,
  };
  const typed: ExampleOf = (key) => fieldExample(key, data, takes, language, t);
  const values = valuesOf(fields, typed, writing);
  const facts = {
    fields,
    shown: { values },
    state: { phase: 'before' },
    workedOut: workedOut({ values }, style),
  } as const;
  return (key) => {
    const { value, isPreset } = isComputed(key)
      ? { value: computedText(key, facts, writing) ?? '', isPreset: false }
      : typed(key);
    return { value: asInForm(key, value), isPreset };
  };
}
