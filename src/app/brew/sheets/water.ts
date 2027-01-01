import { inject } from '@angular/core';

import { EntityChooser } from '../../../services/entity-chooser';
import { BrewEntryEditor } from '../brew-form/brew-entry-editor';
import { BrewEntryState } from '../brew-form/brew-entry-state';
import type { SheetOpener } from './sheet-opener';

/** The water. */
export const open: SheetOpener = async ({ above }) => {
  const editor = inject(BrewEntryEditor);
  const chooser = inject(EntityChooser);
  const { draft, stored } = inject(BrewEntryState).entry();
  const chosen = await chooser.choose(
    'water',
    {
      selectedValues: [draft.values.water],
      showFinished: stored !== undefined,
    },
    above,
  );
  if (chosen?.uuids[0]) {
    editor.put('water', { water: chosen.uuids[0] });
  }
};
