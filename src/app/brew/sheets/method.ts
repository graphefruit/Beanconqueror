import { inject } from '@angular/core';

import { EntityChooser } from '../../../services/entity-chooser';
import { BrewEntryEditor } from '../brew-form/brew-entry-editor';
import { BrewEntryState } from '../brew-form/brew-entry-state';
import { setUpFirst } from './first-one';
import type { SheetOpener } from './sheet-opener';

/** The method of preparation. */
export const open: SheetOpener = async ({ above }) => {
  const first = setUpFirst('method');
  if (first) {
    await first;
    return;
  }
  const editor = inject(BrewEntryEditor);
  const chooser = inject(EntityChooser);
  const { draft, stored } = inject(BrewEntryState).entry();
  const chosen = await chooser.choose(
    'preparation',
    {
      selectedValues: [draft.values.method_of_preparation],
      showFinished: stored !== undefined,
    },
    above,
  );
  if (chosen?.uuids[0]) {
    editor.chooseMethod(chosen.uuids[0]);
  }
};
