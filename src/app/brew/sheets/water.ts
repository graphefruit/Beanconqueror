import { inject } from '@angular/core';

import { BrewEntryEditor } from '../brew-form/brew-entry-editor';
import { askFor } from './ask-for';
import type { SheetOpener } from './sheet-opener';

/** The water. */
export const open: SheetOpener = async ({ above }) => {
  const editor = inject(BrewEntryEditor);
  const chosen = await askFor('water', above, ({ water }, showFinished) => ({
    selectedValues: [water],
    showFinished,
  }));
  if (chosen?.uuids[0]) {
    editor.put('water', { water: chosen.uuids[0] });
  }
};
