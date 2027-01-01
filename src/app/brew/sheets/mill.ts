import { inject } from '@angular/core';

import { EntityChooser } from '../../../services/entity-chooser';
import { BrewEntryEditor } from '../brew-form/brew-entry-editor';
import { BrewEntryState } from '../brew-form/brew-entry-state';
import { setUpFirst } from './first-one';
import type { SheetOpener } from './sheet-opener';

/** The grinder, with its burrs where it has a choice of them. */
export const open: SheetOpener = async ({ above }) => {
  const first = setUpFirst('mill');
  if (first) {
    await first;
    return;
  }
  const editor = inject(BrewEntryEditor);
  const chooser = inject(EntityChooser);
  const { draft, stored } = inject(BrewEntryState).entry();
  const { mill, mill_burr, method_of_preparation } = draft.values;
  const isStored = stored !== undefined;
  const chosen = await chooser.choose(
    'mill',
    {
      selectedValues: [mill],
      withBurrs: true,
      selectedBurr: mill_burr,
      keepsBurr: isStored,
      preparationId: method_of_preparation,
      showFinished: isStored,
    },
    above,
  );
  if (chosen?.uuids[0]) {
    editor.chooseMill(chosen.uuids[0], chosen.burr);
  }
};
