import { computed, inject } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { openSheet } from '../../../components/ui/sheet/open-sheet';
import {
  BREW_QUANTITY_UNITS,
  brewQuantityTypeName,
} from '../../../enums/brews/brewQuantityTypes';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { boxLabel } from '../../../stores/brews/brew-field-rules';
import { BrewEntryEditor } from '../brew-form/brew-entry-editor';
import { BrewFormFacts } from '../brew-form/brew-form-facts';
import { ValueTakes } from '../brew-form/value-takes';
import {
  AmountsSheetComponent,
  type AmountUnit,
} from './amounts-sheet.component';
import type { SheetOpener } from './sheet-opener';
import { untilBegun } from './until-begun';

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
        // The box itself has no unit while the amount is being weighed.
        const unit = brewQuantityTypeName(now.shown.values[`${field}_type`]);
        const { key } =
          BREW_QUANTITY_UNITS.find(({ symbol }) => symbol === unit) ??
          BREW_QUANTITY_UNITS[0];
        return { field, label: boxLabel(field), unit: key };
      },
    );
  });

  const { end, stop } = untilBegun();
  const { data } = await openSheet<number>(inject(ModalController), {
    component: AmountsSheetComponent,
    props: {
      amounts,
      vesselWeight: facts.now().vesselWeight,
      choose: (field: AmountUnit['field'], unit: AmountUnit['unit']) =>
        editor.put(field, { [`${field}_type`]: unit }),
    },
    tablet: tablet(),
    focus: 'title',
    ...(above && { above }),
    end,
  });
  stop();
  if (data !== undefined) {
    takes.takeOver('brew_beverage_quantity', data);
  }
};
