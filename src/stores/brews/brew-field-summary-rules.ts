import {
  BrewOrderField,
  readBrewFieldOrder,
  StoredBrewOrder,
} from './brew-field-order-rules';

/**
 * What the fields of a method or of the settings add up to, as pure
 * functions: one count for "What do you record?", the overview below it and
 * the page of the fields, so a number means the same everywhere.
 */

/** The sets of brew parameters the summary reads; a missing switch is off. */
export interface BrewFieldSets {
  readonly manage_parameters: object;
  readonly default_last_coffee_parameters: object;
  readonly brew_order: StoredBrewOrder;
}

/** Whether `key` is switched on in `set`. */
export function switchedOn(set: object, key: string): boolean {
  return (set as Readonly<Record<string, unknown>>)[key] === true;
}

export interface BrewFieldSummary {
  /** Fields in the form, bean and method included. */
  readonly inForm: number;
  /** All fields that can be in the form. */
  readonly total: number;
  /** The fields of the form preset from the last brew, in the form's order. */
  readonly prefilled: readonly BrewOrderField[];
}

/**
 * Fields that are never preset: the method is the one the form is of, and
 * brew time and photos belong to each brew.
 */
const NEVER_PRESET: ReadonlySet<BrewOrderField> = new Set([
  'method_of_preparation',
  'set_custom_brew_time',
  'attachments',
]);

/** Whether the form shows `key`; an espresso has no water amount of its own. */
export function brewFieldInForm(
  sets: Pick<BrewFieldSets, 'manage_parameters'>,
  key: BrewOrderField,
  espresso: boolean,
): boolean {
  return (
    switchedOn(sets.manage_parameters, key) &&
    !(espresso && key === 'brew_quantity')
  );
}

/** Whether a new brew takes `key` over from the last brew. */
export function brewFieldPrefilled(
  sets: Pick<
    BrewFieldSets,
    'manage_parameters' | 'default_last_coffee_parameters'
  >,
  key: BrewOrderField,
): boolean {
  return (
    switchedOn(sets.manage_parameters, 'set_last_coffee_brew') &&
    !NEVER_PRESET.has(key) &&
    switchedOn(sets.default_last_coffee_parameters, key)
  );
}

export function brewFieldSummary(
  sets: BrewFieldSets,
  espresso: boolean,
): BrewFieldSummary {
  const order = readBrewFieldOrder(sets.brew_order);
  const inForm = order.filter((key) => brewFieldInForm(sets, key, espresso));
  return {
    inForm: inForm.length,
    total: order.length,
    prefilled: inForm.filter((key) => brewFieldPrefilled(sets, key)),
  };
}
