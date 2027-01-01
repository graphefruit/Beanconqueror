import { inject } from '@angular/core';

import { BrewEntryEditor } from '../brew-form/brew-entry-editor';
import { askFor } from './ask-for';
import type { SheetOpener } from './sheet-opener';

/** The tools of the method. */
export const open: SheetOpener = async ({ above }) => {
  const editor = inject(BrewEntryEditor);
  const chosen = await askFor(
    'preparation-tool',
    above,
    ({ method_of_preparation, method_of_preparation_tools }, showFinished) => ({
      selectedValues: method_of_preparation_tools,
      multiple: true,
      preparationId: method_of_preparation,
      showFinished,
    }),
  );
  if (chosen) {
    editor.put('method_of_preparation_tool', {
      method_of_preparation_tools: [...chosen.uuids],
    });
  }
};
