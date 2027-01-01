import { computed, inject, Injectable } from '@angular/core';

import { BrewBeanNames } from '../../../services/brewBeanNames/brew-bean-names';
import { storedOne } from '../../../stores/brews/brew-choice-rules';
import type {
  HeldEntry,
  HeldRule,
} from '../../../stores/brews/brew-entry-held';
import { hasStoredShot } from '../../../stores/brews/brew-entry-rules';
import type { ChangeFacts } from '../../../stores/brews/changed-value-rules';
import { isUnderWay } from '../../../stores/brews/field-use-rules';
import { MACHINE_TYPE_KEYS } from '../../profile/devices/devices';
import type { ChangeAsked } from '../sheets/change-title-rules';
import { toldChange, type ToldChange } from '../sheets/change-view-rules';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormFacts } from './brew-form-facts';
import { BREW_SESSION } from './brew-form-session';
import { BrewFormSources } from './brew-form-sources';

/**
 * What another bean, method, grinder or source changes in the form of a brew, in words: the last
 * choice for the line that stays, and one that somebody is still asked about. Undefined where
 * nothing was chosen in the place of another, and as long as the brew is under way, when nothing
 * of it can be taken back.
 */
@Injectable()
export class BrewFormChange {
  private readonly brew = inject(BrewEntryState);
  private readonly session = inject(BREW_SESSION);
  private readonly facts = inject(BrewFormFacts);
  private readonly stored = inject(BrewFormSources);
  private readonly beanNames = inject(BrewBeanNames);

  /** The shot is over, so what is chosen now only puts right what it was made with. */
  private readonly isOver = computed(
    () => this.session.state().phase === 'done',
  );

  public readonly told = computed(() => {
    const now = { facts: this.facts.now(), words: this.facts.words() };
    const change = isUnderWay(now.facts.state)
      ? undefined
      : this.brew.changeFacts(now, this.facts.equipmentSources());
    return change && this.inWords(change, { isAsked: false });
  });

  /** What a rule would change. Undefined also where it changes nothing, or does not hold now. */
  public wouldBe(rule: HeldRule): ToldChange | undefined {
    const held = this.brew.after(rule);
    const before = this.brew.entry();
    if (!held || held.entry.draft.change?.before !== before.draft) {
      return undefined;
    }
    const now = this.facts.momentOf(held.entry, this.brew.measured());
    const change = this.brew.changeFacts(
      now,
      this.facts.equipmentSources(),
      held,
    );
    return (
      change &&
      this.inWords(change, { isAsked: true, machines: this.machinesOf(held) })
    );
  }

  private inWords(
    change: ChangeFacts,
    asked: Omit<ChangeAsked, 'isOver'>,
  ): ToldChange | undefined {
    const { settings, beans, methods, mills, index } = this.stored.choice();
    const beanOf = (uuid: string) => storedOne(beans, uuid);
    return toldChange(
      change,
      {
        settings,
        methods,
        index,
        methodOf: (uuid) => storedOne(methods, uuid),
        millOf: (uuid) => storedOne(mills, uuid),
        beanOf,
        titlesOf: (parts) => this.beanNames.partTitles(parts, beanOf),
        words: this.facts.dayWords(),
      },
      { ...asked, isOver: this.isOver() },
    );
  }

  /** The machine that the brew lets go of, and the one that it connects then. */
  private machinesOf({ entry }: HeldEntry): ChangeAsked['machines'] {
    const { methods } = this.stored.choice();
    const before = this.brew.entry();
    if (hasStoredShot(before)) {
      return {};
    }
    const machineOf = ({ draft }: typeof entry) =>
      storedOne(methods, draft.values.method_of_preparation)
        ?.connectedPreparationDevice;
    const [old, next] = [before, entry].map(machineOf);
    const isSame = old?.type === next?.type && old?.url === next?.url;
    const nameOf = (machine: typeof old) => {
      const key = machine && MACHINE_TYPE_KEYS[machine.type];
      return key ? this.facts.words().t(key) : '';
    };
    return isSame ? {} : { goes: nameOf(old), comes: nameOf(next) };
  }
}
