import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { BrewFieldSummary } from '../brews/brew-field-summary-rules';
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
  language: string,
): FieldsOverview {
  const methods = preparations
    .filter((preparation) => !preparation.finished)
    .sort((a, b) => a.name.localeCompare(b.name, language))
    .map((preparation) => ({
      uuid: preparation.config.uuid,
      preparation,
      fields: ownFieldSummary(preparation),
    }));
  return {
    methods,
    templateFor: methods
      .filter((method) => method.fields === undefined)
      .map((method) => method.preparation.name),
  };
}
