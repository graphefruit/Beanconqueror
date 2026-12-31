import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import type { DraftField } from './brew-draft';
import {
  DraftPreparation,
  PrefillSwitches,
  startsFromEarlierBrew,
  takenFields,
} from './brew-draft-rules';
import {
  BrewOrderField,
  isBrewOrderField,
  readBrewFieldOrder,
  StoredBrewOrder,
} from './brew-field-order-rules';
import { shownFields } from './brew-field-rules';

/**
 * What a new and a repeated brew take over of an earlier one, for the pages that show it, as
 * pure functions. They ask the rules that fill the form, so page and brew cannot differ.
 */

/** Whose switches decide where a method has none of its own. */
export type StoredTemplateFields = PrefillSwitches & {
  readonly brew_order: StoredBrewOrder;
};

/** What is stored of a method that decides about its fields. */
export type StoredMethodFields = StoredTemplateFields & {
  readonly use_custom_parameters: boolean;
  readonly style_type: PREPARATION_STYLE_TYPE;
};

export interface TakeOver {
  /** The fields that the form has, bean and method included, in its order. */
  readonly inForm: readonly BrewOrderField[];
  /** A new brew starts from an earlier one. */
  readonly starts: boolean;
  /** Those of the form that a new brew takes over. */
  readonly fresh: readonly BrewOrderField[];
  /** Those of the form that a repeated brew takes over. */
  readonly repeated: readonly BrewOrderField[];
  /** Whose choice of fields decides. */
  readonly freshFrom: 'own' | 'template';
  readonly repeatedFrom: 'own' | 'template';
  /** It starts although the switch that is shown is off: what switches it on. */
  readonly despite?: 'template' | 'stored';
}

/**
 * Fields that are never taken over: the method is the one the form is of, and
 * brew time and photos belong to each brew.
 */
const NEVER_TAKEN: ReadonlySet<BrewOrderField> = new Set<BrewOrderField>([
  'method_of_preparation',
  'set_custom_brew_time',
  'attachments',
]);

/** An old entry can lack a whole set; nothing is switched on in it then. */
function withAllSets<T extends StoredTemplateFields>(stored: T): T {
  return {
    ...stored,
    manage_parameters: stored.manage_parameters ?? {},
    default_last_coffee_parameters: stored.default_last_coffee_parameters ?? {},
    repeat_coffee_parameters: stored.repeat_coffee_parameters ?? {},
    brew_order: stored.brew_order ?? {},
  };
}

/** The template has all its fields: it is for filter and espresso alike. */
function fieldsInForm(
  settings: StoredTemplateFields,
  method: StoredMethodFields | undefined,
): BrewOrderField[] {
  const { brew_order } =
    method?.use_custom_parameters === true ? method : settings;
  const shown = new Set<string>(
    shownFields(
      settings,
      method ?? {
        ...settings,
        use_custom_parameters: true,
        style_type: PREPARATION_STYLE_TYPE.POUR_OVER,
      },
    ),
  );
  return readBrewFieldOrder(brew_order).filter((key) => shown.has(key));
}

/**
 * What a brew with `method` takes over, or one with any method that follows the template,
 * without one. A page that shows a method with the fields of the template still has to give
 * the stored ones: their switch counts although nobody sees it.
 */
export function takeOver(
  method: StoredMethodFields | undefined,
  settings: StoredTemplateFields,
): TakeOver {
  const template = withAllSets(settings);
  const own = method && withAllSets(method);
  const preparation: DraftPreparation = {
    ...(own ?? {
      ...template,
      manage_parameters: {},
      use_custom_parameters: false,
    }),
    // Asked for nothing here.
    tools: [],
  };
  const inForm = fieldsInForm(template, own);
  const taken = (entry: 'new' | 'repeat') => {
    const takes = takenFields(entry, preparation, template);
    return inForm.filter(
      (key) => !NEVER_TAKEN.has(key) && takes(key as DraftField),
    );
  };
  const hasOwn = preparation.use_custom_parameters === true;
  const ownStarts = preparation.manage_parameters.set_last_coffee_brew === true;
  const templateStarts =
    template.manage_parameters.set_last_coffee_brew === true;
  const starts = startsFromEarlierBrew(preparation, template);
  return {
    inForm,
    starts,
    fresh: starts ? taken('new') : [],
    repeated: taken('repeat'),
    freshFrom: hasOwn && ownStarts ? 'own' : 'template',
    repeatedFrom:
      hasOwn &&
      preparation.repeat_coffee_parameters.repeat_coffee_active === true
        ? 'own'
        : 'template',
    ...(hasOwn && !ownStarts && templateStarts
      ? { despite: 'template' as const }
      : {}),
    ...(!hasOwn && ownStarts && !templateStarts
      ? { despite: 'stored' as const }
      : {}),
  };
}
