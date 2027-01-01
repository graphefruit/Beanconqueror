import { computed, inject } from '@angular/core';

import { storedOne } from '../../../stores/brews/brew-choice-rules';
import { withoutMerged } from '../../../stores/mills/merge-rules';
import { millsInUse } from '../../../stores/mills/mill-rules';
import { BrewEntryState } from '../brew-form/brew-entry-state';
import { BrewFormFacts } from '../brew-form/brew-form-facts';
import { BrewFormSources } from '../brew-form/brew-form-sources';
import { BurrInstalling } from '../brew-form/burr-installing';
import { injectChoose } from './choosing';
import { setUpFirst } from './first-one';
import {
  millKeyOf,
  millOfKey,
  millPicks,
  pickedMill,
  type MillPickFacts,
} from './mill-pick-rules';
import { pick } from './picking';
import type { SheetOpener } from './sheet-opener';

/** The grinder, with its burrs where it has a choice of them. */
export const open: SheetOpener = async ({ above }) => {
  const first = setUpFirst('mill');
  if (first) {
    await first;
    return false;
  }
  const choose = injectChoose(above);
  const { choice, brewsOf, millUsage } = inject(BrewFormSources);
  const facts = inject(BrewFormFacts);
  const burrs = inject(BurrInstalling);
  const { draft, stored } = inject(BrewEntryState).entry();
  const { bean, mill, mill_burr, method_of_preparation } = draft.values;

  const picks = computed<MillPickFacts>(() => {
    const { beans, mills } = choice();
    const all = withoutMerged(mills);
    return {
      open: millsInUse(
        all.filter(({ finished }) => !finished),
        millUsage(),
        brewsOf(method_of_preparation),
      ),
      archive:
        stored || storedOne(mills, mill)?.finished
          ? all.filter(({ finished }) => finished)
          : [],
      chosen: { mill, ...(mill_burr && { burr: mill_burr }) },
      keepsBurr: stored !== undefined,
      lastGrind: (one, burr) => facts.lastGrindOn(one, burr),
      bean: storedOne(beans, bean)?.name ?? '',
      method: facts.method()?.name ?? '',
      installs: burrs.offer()?.name,
      t: facts.words().t,
    };
  });
  burrs.hush();
  const key = await pick({
    view: computed(() => millPicks(picks())),
    picked: pickedMill(picks()),
    act: () => burrs.install(),
    step: 'mill',
    stored: () => choice().mills.map(({ config }) => config.uuid),
    keyOf: (added) => millKeyOf(added),
    above,
  });
  return key ? choose({ of: 'mill', ...millOfKey(key) }) : false;
};
