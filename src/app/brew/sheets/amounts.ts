import { computed, inject } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { openSheet } from '../../../components/ui/sheet/open-sheet';
import { BREW_QUANTITY_UNITS } from '../../../enums/brews/brewQuantityTypes';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { fieldView } from '../../../stores/brews/field-view-rules';
import { BrewEntryEditor } from '../brew-form/brew-entry-editor';
import { BrewFormFacts } from '../brew-form/brew-form-facts';
import { ValueTakes } from '../brew-form/value-takes';
import {
  AmountsSheetComponent,
  type AmountUnit,
} from './amounts-sheet.component';
import type { SheetOpener } from './sheet-opener';

const AMOUNTS = ['brew_quantity', 'brew_beverage_quantity'] as const;

/** Grams or millilitres, and the beverage worked out from its vessel. */
export const open: SheetOpener = async ({ above }) => {
  const { tablet } = inject(TabletLayoutService);
  const facts = inject(BrewFormFacts);
  const editor = inject(BrewEntryEditor);
  const takes = inject(ValueTakes);
  const amounts = computed<AmountUnit[]>(() => {
    const now = facts.now();
    return AMOUNTS.filter((field) => now.fields.includes(field)).map(
      (field) => {
        const { label, unit } = fieldView(field, now, facts.words());
        const { key } = BREW_QUANTITY_UNITS.find(
          ({ symbol }) => symbol === unit,
        );
        return { field, label, unit: key };
      },
    );
  });

  const { data } = await openSheet<number>(inject(ModalController), {
    component: AmountsSheetComponent,
    props: {
      amounts,
      vesselWeight: facts.now().vesselWeight,
      choose: (field: AmountUnit['field'], unit: AmountUnit['unit']) =>
        editor.put(field, { [`${field}_type`]: unit }),
    },
    tablet: tablet(),
    flat: true,
    focus: 'title',
    ...(above && { above }),
  });
  if (data !== undefined) {
    takes.takeOver('brew_beverage_quantity', data);
  }
};
