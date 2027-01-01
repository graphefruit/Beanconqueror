import { computed, inject, Injectable } from '@angular/core';

import { BrewBeanNames } from '../../../services/brewBeanNames/brew-bean-names';
import { storedOne } from '../../../stores/brews/brew-choice-rules';
import { isUnderWay } from '../../../stores/brews/field-use-rules';
import { toldChange } from '../sheets/change-view-rules';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormFacts } from './brew-form-facts';
import { BrewFormSources } from './brew-form-sources';

/**
 * What the last bean, method, grinder or source has changed in the form of a brew, in words for
 * its sheet and for the line that stays. Undefined where nothing was chosen in the place of
 * another, and as long as the brew is under way, when nothing of it can be taken back.
 */
@Injectable()
export class BrewFormChange {
  private readonly brew = inject(BrewEntryState);
  private readonly facts = inject(BrewFormFacts);
  private readonly stored = inject(BrewFormSources);
  private readonly beanNames = inject(BrewBeanNames);

  public readonly told = computed(() => {
    const now = { facts: this.facts.now(), words: this.facts.words() };
    const change = isUnderWay(now.facts.state)
      ? undefined
      : this.brew.changeFacts(now, this.facts.equipmentSources());
    if (!change) {
      return undefined;
    }
    const { settings, beans, methods, mills, index } = this.stored.choice();
    const beanOf = (uuid: string) => storedOne(beans, uuid);
    return toldChange(change, {
      settings,
      methods,
      index,
      methodOf: (uuid) => storedOne(methods, uuid),
      millOf: (uuid) => storedOne(mills, uuid),
      beanOf,
      titlesOf: (parts) => this.beanNames.partTitles(parts, beanOf),
      words: this.facts.dayWords(),
    });
  });
}
