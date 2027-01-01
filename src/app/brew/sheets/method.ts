import { computed, inject } from '@angular/core';

import { storedOne } from '../../../stores/brews/brew-choice-rules';
import { inListOrder } from '../../../stores/preparations/preparation-list-rules';
import { BrewEntryState } from '../brew-form/brew-entry-state';
import { BrewFormChoices } from '../brew-form/brew-form-choices';
import { BrewFormFacts } from '../brew-form/brew-form-facts';
import { BrewFormSources } from '../brew-form/brew-form-sources';
import { machineNameOf } from '../brew-form/machine-name';
import { injectChoose } from './choosing';
import { setUpFirst } from './first-one';
import { methodPicks } from './method-pick-rules';
import { pick } from './picking';
import type { SheetOpener } from './sheet-opener';

/** The method of preparation. */
export const open: SheetOpener = async ({ above }) => {
  const first = setUpFirst('method');
  if (first) {
    await first;
    return false;
  }
  const choose = injectChoose(above);
  const { choice } = inject(BrewFormSources);
  const facts = inject(BrewFormFacts);
  const { machineStanding } = inject(BrewFormChoices);
  const { draft, stored } = inject(BrewEntryState).entry();
  const chosen = draft.values.method_of_preparation;

  const view = computed(() => {
    const { methods, methodUsage, settings } = choice();
    const words = facts.dayWords();
    const usage = methodUsage();
    const standing = machineStanding();
    return methodPicks({
      open: inListOrder(methods, usage, settings.preparation_sort.OPEN),
      archive:
        stored || storedOne(methods, chosen)?.finished
          ? methods.filter(({ finished }) => finished)
          : [],
      chosen,
      usage,
      machineOf: (method) => machineNameOf(method, words.t),
      stands: standing && { text: standing.state, isThere: standing.isThere },
      words,
    });
  });
  const uuid = await pick({
    view,
    picked: chosen,
    step: 'preparation',
    stored: () => choice().methods.map(({ config }) => config.uuid),
    keyOf: (added) => added,
    above,
  });
  return uuid ? choose({ of: 'method', uuid }) : false;
};
