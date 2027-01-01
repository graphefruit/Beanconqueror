import { inject } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { openSheet } from '../../../components/ui/sheet/open-sheet';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { storedOne } from '../../../stores/brews/brew-choice-rules';
import { isUnderWay } from '../../../stores/brews/field-use-rules';
import {
  burrOfBrew,
  burrsOf,
  burrText,
  installedBurr,
  shownBurrName,
} from '../../../stores/mills/burr-rules';
import { ratingBounds } from '../../../stores/settings/settings-view-rules';
import { BrewEntryState } from '../brew-form/brew-entry-state';
import { BrewFormFacts } from '../brew-form/brew-form-facts';
import { BREW_SESSION } from '../brew-form/brew-form-session';
import { BrewFormSources } from '../brew-form/brew-form-sources';
import { ValueTakes } from '../brew-form/value-takes';
import { injectChoose } from './choosing';
import {
  grindHistoryView,
  type GrindHistoryFacts,
  type GrindHistoryView,
} from './grind-history-rules';
import {
  BURRS_ROLE,
  GrindHistorySheetComponent,
} from './grind-history-sheet.component';
import type { SheetOpener } from './sheet-opener';
import { untilBegun, type SheetEnd } from './until-begun';

/** The grind sizes that this bean was brewed with, and what each has brought; a tap takes it. */
export const open: SheetOpener = async ({ above }) => {
  const takes = inject(ValueTakes);
  const choose = injectChoose(above);
  const { mill } = inject(BrewEntryState).entry().draft.values;
  // In a brew that runs it can be opened as well, to read and to take one of its own.
  const isRunning = isUnderWay(inject(BREW_SESSION).state());
  const { end, stop }: Partial<SheetEnd> = isRunning ? {} : untilBegun();
  const { data, role } = await openSheet<string>(inject(ModalController), {
    component: GrindHistorySheetComponent,
    props: { history: historyNow() },
    tablet: inject(TabletLayoutService).tablet(),
    focus: 'title',
    ...(end && { end }),
    ...(above && { above }),
  });
  stop?.();
  if (data === undefined) {
    return false;
  }
  if (role === BURRS_ROLE) {
    return choose({ of: 'mill', mill, mill_burr: data });
  }
  takes.take({ do: 'take', field: 'grind_size', from: 'last', text: data });
  return false;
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
      ...burrsOfBrew(),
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

/** Those of the brew and the others of its grinder; nothing where that has no choice of them. */
function burrsOfBrew(): Pick<GrindHistoryFacts, 'burrs' | 'others'> {
  const facts = inject(BrewFormFacts);
  const { draft } = inject(BrewEntryState).entry();
  const isLocked = isUnderWay(inject(BREW_SESSION).state());
  const mill = facts.mill();
  const own = mill && burrOfBrew(mill, draft.values);
  if (!mill || !own || burrsOf(mill).length < 2) {
    return {};
  }
  const { t } = facts.words();
  const installed = installedBurr(mill)?.config.uuid;
  return {
    burrs: {
      name: burrText(own, t),
      isInstalled: own.config.uuid === installed,
    },
    others: burrsOf(mill)
      .filter((burr) => burr !== own)
      .map(({ config: { uuid }, name, archived }) => ({
        burr: uuid,
        name: burrText({ name }, t),
        isInstalled: uuid === installed,
        isFree: archived !== true && !isLocked,
        brews: facts.grindHistory(uuid),
      })),
  };
}

/** The brew with another bean that the grind size was filled in from. */
function takenFromBean(): GrindHistoryFacts['takenFrom'] {
  const from = inject(BrewFormFacts).beanOfGrind();
  const { beans } = inject(BrewFormSources).choice();
  const bean = from && storedOne(beans, from.bean)?.name;
  return bean ? { bean, at: from.at } : undefined;
}
