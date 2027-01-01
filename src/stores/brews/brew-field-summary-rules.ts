import {
  BREW_ORDER_FIELDS,
  BrewOrderField,
  StoredBrewOrder,
} from './brew-field-order-rules';
import {
  StoredMethodFields,
  StoredTemplateFields,
  takeOver,
} from './brew-takeover-rules';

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

/** Whether `key` is switched on in `set`, which an old entry can lack. */
export function switchedOn(set: object | undefined, key: string): boolean {
  return (set as Readonly<Record<string, unknown>> | undefined)?.[key] === true;
}

export interface BrewFieldSummary {
  /** Fields in the form, bean and method included. */
  readonly inForm: number;
  /** All fields the list of the fields shows. */
  readonly total: number;
  /** The fields of the form that a new brew takes over, in the form's order. */
  readonly prefilled: readonly BrewOrderField[];
}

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

/**
 * Whether the list of the fields shows `key`. The brew form does not ask for
 * the bean feed or a target yet, so their switches would do nothing. What the temperature time
 * measures is open, so it is no field to choose; who has it keeps it, and its
 * place, until it is switched off.
 */
export function brewFieldListed(
  sets: Pick<BrewFieldSets, 'manage_parameters'>,
  key: BrewOrderField,
): boolean {
  return (
    key !== 'mill_feed' &&
    key !== 'target_weight' &&
    (key !== 'brew_temperature_time' || switchedOn(sets.manage_parameters, key))
  );
}

/**
 * What the form of `method` has and what a new brew takes over in it; without
 * a method what the template has and gives to those that follow it.
 */
export function brewFieldSummary(
  method: StoredMethodFields | undefined,
  settings: StoredTemplateFields,
): BrewFieldSummary {
  const { inForm, fresh } = takeOver(method, settings);
  const sets = method?.use_custom_parameters === true ? method : settings;
  return {
    inForm: inForm.length,
    total: BREW_ORDER_FIELDS.filter((key) => brewFieldListed(sets, key)).length,
    prefilled: fresh,
  };
}
