import { inject } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { openSheet } from '../../../components/ui/sheet/open-sheet';
import BREW_TRACKING from '../../../data/tracking/brewTracking';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { ValueTakes } from '../brew-form/value-takes';
import { BrixSheetComponent } from './brix-sheet.component';
import type { SheetOpener } from './sheet-opener';

/** The TDS worked out from what a refractometer for sugar shows. */
export const open: SheetOpener = async ({ above }) => {
  const { tablet } = inject(TabletLayoutService);
  const takes = inject(ValueTakes);
  inject(UIAnalytics).trackEvent(
    BREW_TRACKING.TITLE,
    BREW_TRACKING.ACTIONS.BRIX_CALCULATION,
  );

  const { data } = await openSheet<number>(inject(ModalController), {
    component: BrixSheetComponent,
    props: {},
    tablet: tablet(),
    flat: true,
    focus: true,
    ...(above && { above }),
  });
  if (data !== undefined) {
    takes.takeOver('tds', data);
  }
};
