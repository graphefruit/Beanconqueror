import { inject } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { openSheet } from '../../../components/ui/sheet/open-sheet';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { storedOne } from '../../../stores/brews/brew-choice-rules';
import { shownBurrName } from '../../../stores/mills/burr-rules';
import { ratingBounds } from '../../../stores/settings/settings-view-rules';
import { BrewEntryState } from '../brew-form/brew-entry-state';
import { BrewFormFacts } from '../brew-form/brew-form-facts';
import { BrewFormSources } from '../brew-form/brew-form-sources';
import { ValueTakes } from '../brew-form/value-takes';
import {
  grindHistoryView,
  type GrindHistoryFacts,
  type GrindHistoryView,
} from './grind-history-rules';
import { GrindHistorySheetComponent } from './grind-history-sheet.component';
import type { SheetOpener } from './sheet-opener';

/** The grind sizes that this bean was brewed with, and what each has brought; a tap takes it. */
export const open: SheetOpener = async ({ above }) => {
  const takes = inject(ValueTakes);
  const { data: text } = await openSheet<string>(inject(ModalController), {
    component: GrindHistorySheetComponent,
    props: { history: historyNow() },
    tablet: inject(TabletLayoutService).tablet(),
    flat: true,
    focus: 'title',
    ...(above && { above }),
  });
  if (text !== undefined) {
    takes.take({ do: 'take', field: 'grind_size', from: 'last', text });
  }
};

function historyNow(): GrindHistoryView {
  const facts = inject(BrewFormFacts);
  const { settings, choice } = inject(BrewFormSources);
  const { values } = inject(BrewEntryState).entry().draft;
  const mill = facts.mill();
  const takenFrom = takenFromBean();
  return grindHistoryView(
    {
      names: [
        storedOne(choice().beans, values.bean)?.name ?? '',
        mill?.name ?? '',
        shownBurrName(mill, values),
        facts.method()?.name ?? '',
      ],
      brews: facts.grindHistory(),
      // That of another grinder is none of these.
      set: facts.now().grindFor ? '' : values.grind_size,
      ...(takenFrom && { takenFrom }),
    },
    {
      field: facts.words(),
      day: facts.dayWords(),
      rating: ratingBounds(settings(), 'brew'),
    },
  );
}

/** The brew with another bean that the grind size was filled in from. */
function takenFromBean(): GrindHistoryFacts['takenFrom'] {
  const from = inject(BrewFormFacts).beanOfGrind();
  const { beans } = inject(BrewFormSources).choice();
  const bean = from && storedOne(beans, from.bean)?.name;
  return bean ? { bean, at: from.at } : undefined;
}
