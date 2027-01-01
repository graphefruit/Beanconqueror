import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { BrewCardSets, brewCardSource } from '../brews/brew-card-rules';
import { StoredTemplateFields, takeOver } from '../brews/brew-takeover-rules';
import { standardFill } from '../core/card-level-rules';
import { languageTag } from '../core/number-text';
import { DeepReadonly } from '../core/read-only';
import { styleOf } from './preparation-type-rules';

type Method = DeepReadonly<IPreparation>;

/** The current methods by name: those that follow the template, those with own fields. */
export interface FieldsOverview {
  readonly following: readonly Method[];
  readonly own: readonly Method[];
}

/**
 * Archived methods are left out, as on the page of the methods. Those that `before` has stay in
 * the group where it has them.
 */
export function fieldsOverview(
  preparations: readonly Method[],
  language: string,
  before?: FieldsOverview,
): FieldsOverview {
  const has = (group: readonly Method[] | undefined, { config }: Method) =>
    group?.some((method) => method.config.uuid === config.uuid) === true;
  const inOwn = (method: Method) =>
    has(before?.own, method) ||
    (method.use_custom_parameters && !has(before?.following, method));
  const methods = preparations
    .filter((preparation) => !preparation.finished)
    .sort((a, b) => a.name.localeCompare(b.name, languageTag(language)));
  return {
    following: methods.filter((method) => !inOwn(method)),
    own: methods.filter(inOwn),
  };
}

/** What the form of a method has and what a new brew takes over in it. */
export interface MethodFieldCounts {
  readonly inForm: number;
  readonly prefilled: number;
  /** It has own fields, but the template switches it on and chooses. */
  readonly byTemplate: boolean;
}

export function methodFieldCounts(
  method: Method,
  settings: StoredTemplateFields,
): MethodFieldCounts {
  const { inForm, fresh, despite } = takeOver(
    { ...method, style_type: styleOf(method) },
    settings,
  );
  return {
    inForm: inForm.length,
    prefilled: fresh.length,
    byTemplate: despite === 'template',
  };
}

/** How full the standard view of the brew card of a method is, as its tab "Card" counts it. */
export function methodCardFill(
  method: Method,
  settings: BrewCardSets,
): { readonly count: number; readonly max: number } {
  return standardFill(
    brewCardSource(
      method.use_custom_parameters ? method : settings,
      styleOf(method) === PREPARATION_STYLE_TYPE.ESPRESSO,
    ),
  );
}

/** Up to this many names the template names the methods it applies to. */
const NAMED_MAX = 2;

/** How the template says whom it applies to on the page of the views. */
export type TemplateFor =
  | { readonly kind: 'none' }
  | { readonly kind: 'names'; readonly names: readonly string[] }
  | { readonly kind: 'count'; readonly count: number };

/**
 * "Applies to V60 and AeroPress"; from three methods on their number, so
 * the line stays short. Screen readers hear all names.
 */
export function templateForLine(names: readonly string[]): TemplateFor {
  if (names.length === 0) {
    return { kind: 'none' };
  }
  return names.length > NAMED_MAX
    ? { kind: 'count', count: names.length }
    : { kind: 'names', names };
}
