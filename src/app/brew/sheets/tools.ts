import { inject } from '@angular/core';

import { EntityChooser } from '../../../services/entity-chooser';
import { BrewEntryEditor } from '../brew-form/brew-entry-editor';
import { BrewEntryState } from '../brew-form/brew-entry-state';
import type { SheetOpener } from './sheet-opener';

/** The tools of the method. */
export const open: SheetOpener = async ({ above }) => {
  const editor = inject(BrewEntryEditor);
  const chooser = inject(EntityChooser);
  const { draft, stored } = inject(BrewEntryState).entry();
  const { method_of_preparation, method_of_preparation_tools } = draft.values;
  const chosen = await chooser.choose(
    'preparation-tool',
    {
      selectedValues: method_of_preparation_tools,
      multiple: true,
      preparationId: method_of_preparation,
      showFinished: stored !== undefined,
    },
    above,
  );
  if (chosen) {
    editor.put('method_of_preparation_tool', {
      method_of_preparation_tools: [...chosen.uuids],
    });
  }
};
