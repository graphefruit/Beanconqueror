import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { BrewFieldSummary } from '../brews/brew-field-summary-rules';
import { StoredTemplateFields } from '../brews/brew-takeover-rules';
import { languageTag } from '../core/number-text';
import { DeepReadonly } from '../core/read-only';
import { ownFieldSummary } from './preparation-detail-rules';

/** A method on the page of the fields. */
export interface FieldsOverviewMethod {
  readonly uuid: string;
  readonly preparation: DeepReadonly<IPreparation>;
  /** Its own fields ("10 of 25 in the form"); none while it follows the template. */
  readonly fields: BrewFieldSummary | undefined;
}

export interface FieldsOverview {
  readonly methods: readonly FieldsOverviewMethod[];
  /** The names of the methods the template is for ("applies to …"). */
  readonly templateFor: readonly string[];
}

/**
 * What the page of the fields lists: the current methods by name, each with
 * its own fields or as the template, and for whom the template applies.
 * Archived methods are left out, as on the page of the methods.
 */
export function fieldsOverview(
  preparations: readonly DeepReadonly<IPreparation>[],
  settings: StoredTemplateFields,
  language: string,
): FieldsOverview {
  const methods = preparations
    .filter((preparation) => !preparation.finished)
    .sort((a, b) => a.name.localeCompare(b.name, languageTag(language)))
    .map((preparation) => ({
      uuid: preparation.config.uuid,
      preparation,
      fields: ownFieldSummary(preparation, settings),
    }));
  return {
    methods,
    templateFor: methods
      .filter((method) => method.fields === undefined)
      .map((method) => method.preparation.name),
  };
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
