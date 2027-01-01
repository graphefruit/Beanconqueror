import { inject } from '@angular/core';

import { BrewEntryEditor } from '../brew-form/brew-entry-editor';
import { askFor } from './ask-for';
import type { SheetOpener } from './sheet-opener';

/** What the brew runs into, or none; its weight is taken off the scale. */
export const open: SheetOpener = async ({ above }) => {
  const editor = inject(BrewEntryEditor);
  const chosen = await askFor(
    'vessel',
    above,
    ({ vessel, method_of_preparation }) => ({
      chosen: vessel,
      preparationId: method_of_preparation,
    }),
  );
  if (chosen) {
    editor.put('vessel', { vessel: chosen.uuids[0] ?? '' });
  }
};
