import { computed, inject, Injectable } from '@angular/core';

import { BrewBeanNames } from '../../../services/brewBeanNames/brew-bean-names';
import { storedOne } from '../../../stores/brews/brew-choice-rules';
import type { BrewEntry } from '../../../stores/brews/brew-entry';
import type { HeldRule } from '../../../stores/brews/brew-entry-held';
import { hasStoredShot } from '../../../stores/brews/brew-entry-rules';
import type { ChangeFacts } from '../../../stores/brews/changed-value-rules';
import { isUnderWay } from '../../../stores/brews/field-use-rules';
import { faceOf } from '../machines/machine-faces';
import type { ChangeAsked } from '../sheets/change-title-rules';
import { toldChange, type ToldChange } from '../sheets/change-view-rules';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormDevices } from './brew-form-devices';
import { BrewFormFacts } from './brew-form-facts';
import { BREW_SESSION } from './brew-form-session';
import { BrewFormSources } from './brew-form-sources';
import { BurrInstalling } from './burr-installing';
import { machineNameOf } from './machine-name';
import { shownMachine } from './shown-machine';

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
  private readonly burrs = inject(BurrInstalling);
  private readonly devices = inject(BrewFormDevices);
  private readonly machine = shownMachine();

  /** The shot is over, so what is chosen now only puts right what it was made with. */
  private readonly isOver = computed(
    () => this.session.state().phase === 'done',
  );

  public readonly told = computed(() => {
    const now = { facts: this.facts.now(), words: this.facts.words() };
    const change = isUnderWay(now.facts.state)
      ? undefined
      : this.brew.changeFacts(now, this.facts.equipmentSources());
    return change && this.inWords(change, false);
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
    return change && this.inWords(change, true);
  }

  private inWords(
    change: ChangeFacts,
    isAsked: boolean,
  ): ToldChange | undefined {
    const [before, now] = [change.before, change.now].map(
      ({ facts }) => facts.entry,
    );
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
        titlesOf: (parts) => this.beanNames.partTitles(parts, beanOf),
        words: this.facts.dayWords(),
      },
      {
        isAsked,
        isOver: this.isOver(),
        installed: isAsked ? '' : this.burrs.installed(),
        machines: this.machinesOf(before, now),
        programs: {
          before: this.programOf(before),
          now: this.programOf(now),
        },
      },
    );
  }

  /** The machine that the brew lets go of, and the one that it connects then. */
  private machinesOf(
    before: BrewEntry,
    now: BrewEntry,
  ): ChangeAsked['machines'] {
    const { methods } = this.stored.choice();
    if (hasStoredShot(before)) {
      return {};
    }
    const [old, next] = [before, now].map(({ draft }) =>
      storedOne(methods, draft.values.method_of_preparation),
    );
    const urlOf = (method: typeof old) =>
      method?.connectedPreparationDevice?.url;
    const { t } = this.facts.words();
    const [goes, comes] = [old, next].map((method) => machineNameOf(method, t));
    return goes === comes && urlOf(old) === urlOf(next) ? {} : { goes, comes };
  }

  /** What is chosen at the machine of a brew, "P1". */
  private programOf({ machine }: BrewEntry): string {
    const face = faceOf(machine?.type);
    const { names } = this.brew.told();
    return (
      (machine &&
        face?.program?.(
          machine.params,
          { ...this.machine().facts, names },
          this.devices.words(),
        )) ??
      ''
    );
  }
}
