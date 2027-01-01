import { computed, inject, Injectable } from '@angular/core';

import type { BeanPartWeight } from '../../../stores/brews/brew-bean-form-rules';
import { beanPartsOfBrew } from '../../../stores/brews/brew-bean-rules';
import type { BrewFieldKey } from '../../../stores/brews/brew-fields';
import type { FieldView } from '../../../stores/brews/field-view';
import {
  beanWeightView,
  fieldView,
} from '../../../stores/brews/field-view-rules';
import { burrIdOfBrew, installedBurr } from '../../../stores/mills/burr-rules';
import { shownGrind } from '../../../stores/mills/grind-scale';
import { styleKey } from '../../../stores/preparations/preparation-list-rules';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormDevices } from './brew-form-devices';
import { BrewFormFacts } from './brew-form-facts';
import { BREW_SESSION } from './brew-form-session';
import { BrewNeeds } from './brew-needs';
import { FieldAnswers } from './field-answers';
import type { BrewChoices } from './head/bean-amounts';
import { beanSums } from './head/bean-sum-rules';
import {
  beanRow,
  methodRow,
  millRow,
  type MachineStanding,
} from './head/choice-view-rules';
import { methodView, millView } from './plate/chosen-view-rules';
import { shownMachine } from './shown-machine';
import { withAnswers } from './tool-answers';

/** In the order of the work. */
const WEIGHTS: readonly BeanPartWeight[] = ['bean_weight_in', 'grind_weight'];

/** What a brew is made with, as the form shows it: its beans with their weights, method and grinder. */
@Injectable()
export class BrewFormChoices {
  private readonly brew = inject(BrewEntryState);
  private readonly session = inject(BREW_SESSION);
  private readonly facts = inject(BrewFormFacts);
  private readonly devices = inject(BrewFormDevices);
  private readonly answers = inject(FieldAnswers);
  private readonly needs = inject(BrewNeeds);
  private readonly shownMachine = shownMachine();

  private readonly values = computed(() => this.brew.entry().draft.values);
  /** What it has changed is marked once somebody has been told of it. */
  private readonly change = computed(() =>
    this.brew.isUntold() ? undefined : this.brew.entry().draft.change,
  );

  /** One for each bean, as it is called and stands. */
  public readonly beans = computed(() => this.facts.beans());
  public readonly method = computed(() =>
    methodView(this.facts.method(), this.change()),
  );
  public readonly mill = computed(() =>
    this.has('mill')
      ? millView(this.facts.mill(), this.values().mill_burr, this.change())
      : undefined,
  );
  /** Bean, method and grinder with what is weighed, each in a row. */
  public readonly choices = computed((): BrewChoices => {
    const { t, language } = this.facts.words();
    const offered = this.needs.offered();
    const beans = this.beans();
    const parts = beanPartsOfBrew(this.values());
    const weights = WEIGHTS.filter((key) => this.has(key));
    const mill = this.facts.mill();
    return {
      beans: beans.map((line, at) => ({
        choice: beanRow(
          line,
          { at, count: beans.length, isAnyThere: offered.bean },
          t,
        ),
        amounts: line.bean
          ? weights.map((key) => this.weightOf(key, beans.length > 1, at))
          : [],
      })),
      sums: beans[0]?.bean ? beanSums(parts, weights, { t, language }) : {},
      method: methodRow(
        this.facts.method() && this.method(),
        {
          isAnyThere: offered.method,
          style: this.brew.style() ? styleKey(this.brew.style()) : '',
          machine: this.machineStanding(),
        },
        t,
      ),
      // Whoever begins a brew without one is led there.
      ...((this.has('mill') || !mill) && {
        mill: millRow(
          mill && millView(mill, this.values().mill_burr, this.change()),
          {
            isAnyThere: offered.mill,
            isBuiltIn:
              !!mill &&
              burrIdOfBrew(mill, this.values()) ===
                installedBurr(mill)?.config.uuid,
            lastGrind: this.lastGrind(),
            isNew: this.facts.grindHistory().length === 0,
          },
          t,
        ),
      }),
    };
  });

  /** The bag says by itself what is not enough. */
  private weightOf(
    key: BeanPartWeight,
    isOneOfSeveral: boolean,
    at: number,
  ): FieldView {
    const view = isOneOfSeveral
      ? beanWeightView(key, at, this.facts.now(), this.facts.words())
      : fieldView(key, this.facts.now(), this.facts.words());
    return withAnswers(
      { ...view, hint: undefined },
      this.answers.now(),
      isOneOfSeveral ? at : undefined,
    );
  }

  /** For a brew that is still to come. */
  private machineStanding(): MachineStanding | undefined {
    const { stands } = this.shownMachine();
    if (!stands || this.session.state().phase === 'done') {
      return undefined;
    }
    const isBusy = this.devices.facts().machine?.connected === undefined;
    return {
      state: isBusy
        ? this.facts.words().t('BREW_HEAD.CONNECTING')
        : stands.state,
      isBusy,
    };
  }

  private lastGrind(): string | undefined {
    const { grindScale, language } = this.facts.words();
    const last = this.facts.lastGrind();
    return last && shownGrind(last, grindScale, language);
  }

  private has(field: BrewFieldKey): boolean {
    return this.brew.fields().includes(field);
  }
}
