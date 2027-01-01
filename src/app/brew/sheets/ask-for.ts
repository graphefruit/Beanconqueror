import { inject } from '@angular/core';

import {
  EntityChooser,
  type ChooserInputs,
  type ChooserKind,
  type EntityChoice,
} from '../../../services/entity-chooser';
import type { DraftValues } from '../../../stores/brews/brew-draft';
import { BrewEntryState } from '../brew-form/brew-entry-state';

/**
 * Lets somebody choose something for the open brew from its list, by what the brew has now; only
 * one that is stored has the archive on offer. To be called in the injection context of the form.
 */
export function askFor<K extends ChooserKind>(
  kind: K,
  above: HTMLElement | undefined,
  inputsOf: (
    values: Readonly<DraftValues>,
    isStored: boolean,
  ) => ChooserInputs[K],
): Promise<EntityChoice | undefined> {
  const { draft, stored } = inject(BrewEntryState).entry();
  const inputs = inputsOf(draft.values, stored !== undefined);
  return inject(EntityChooser).choose(kind, inputs, above);
}
