import { inject } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { openSheet } from '../../../components/ui/sheet/open-sheet';
import BREW_TRACKING from '../../../data/tracking/brewTracking';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { BREW_FIELDS } from '../../../stores/brews/brew-fields';
import { roundedNumber } from '../../../stores/core/rounded-number';
import { BrewEntryState } from '../brew-form/brew-entry-state';
import { BrewFormFacts } from '../brew-form/brew-form-facts';
import { ExtractionSheetComponent } from './extraction-sheet.component';
import type { SheetOpener } from './sheet-opener';

/** The app knows the chart of a brew by this name, whichever screen has opened it. */
const CHART_ID = 'brew-extraction';

/** Where the brew lies between weak and strong, once it has a yield. */
export const open: SheetOpener = async ({ above }) => {
  const { tablet } = inject(TabletLayoutService);
  const style = inject(BrewEntryState).style();
  const { shown, workedOut } = inject(BrewFormFacts).now();
  inject(UIAnalytics).trackEvent(
    BREW_TRACKING.TITLE,
    BREW_TRACKING.ACTIONS.EXTRACTION_GRAPH,
  );

  await openSheet(inject(ModalController), {
    component: ExtractionSheetComponent,
    id: CHART_ID,
    props: {
      style,
      values: {
        tds: shown.values.tds,
        // As the field has it that leads here.
        yield: roundedNumber(
          workedOut.calculated_extraction_yield,
          BREW_FIELDS.calculated_extraction_yield.decimals,
        ),
      },
    },
    tablet: tablet(),
    flat: true,
    focus: 'title',
    ...(above && { above }),
  });
};
