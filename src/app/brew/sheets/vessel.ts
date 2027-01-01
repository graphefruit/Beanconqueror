import { inject } from '@angular/core';

import { EntityChooser } from '../../../services/entity-chooser';
import { BrewEntryEditor } from '../brew-form/brew-entry-editor';
import { BrewEntryState } from '../brew-form/brew-entry-state';
import type { SheetOpener } from './sheet-opener';

/** What the brew runs into, or none; its weight is taken off the scale. */
export const open: SheetOpener = async ({ above }) => {
  const editor = inject(BrewEntryEditor);
  const chooser = inject(EntityChooser);
  const { vessel, method_of_preparation } =
    inject(BrewEntryState).entry().draft.values;
  const chosen = await chooser.choose(
    'vessel',
    { chosen: vessel, preparationId: method_of_preparation },
    above,
  );
  if (chosen) {
    editor.put('vessel', { vessel: chosen.uuids[0] ?? '' });
  }
};
