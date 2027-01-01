import { computed, inject, Injectable } from '@angular/core';

import moment from 'moment';

import type { Measured } from '../../../brew-session/brew-session';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import type { IMill } from '../../../interfaces/mill/iMill';
import { BrewBeanNames } from '../../../services/brewBeanNames/brew-bean-names';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { brewBeanLines } from '../../../stores/brews/bean-line-rules';
import { openOne, storedOne } from '../../../stores/brews/brew-choice-rules';
import { grindChoice } from '../../../stores/brews/brew-draft-mill-rules';
import type { BrewEntry } from '../../../stores/brews/brew-entry';
import { workedOut } from '../../../stores/brews/brew-entry-save-rules';
import {
  beanOfGrind,
  type SourceWords,
} from '../../../stores/brews/brew-entry-source-rules';
import {
  equipmentNames,
  fieldsWithoutChoice,
  grinderOfGrind,
  type EquipmentSources,
} from '../../../stores/brews/brew-equipment-rules';
import type { BrewFieldKey } from '../../../stores/brews/brew-fields';
import {
  momentWith,
  type BrewMoment,
} from '../../../stores/brews/changed-value-rules';
import type {
  FieldViewFacts,
  FieldWords,
} from '../../../stores/brews/field-view';
import {
  grindHistory,
  lastGrinds,
  type GroundBrew,
} from '../../../stores/brews/grind-step-rules';
import type { GrindChoice } from '../../../stores/brews/prefill-rules';
import { AppClock } from '../../../stores/core/app-clock';
import type { DeepReadonly } from '../../../stores/core/read-only';
import { grindScaleOf, shownGrind } from '../../../stores/mills/grind-scale';
import { vesselGrams } from '../../../stores/vessels/vessel-rules';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormDevices } from './brew-form-devices';
import { BREW_SESSION } from './brew-form-session';
import { BrewFormSources } from './brew-form-sources';

/**
 * What the views of the parts follow from, gathered once for all of them: the brew as it is shown
 * now, the names of what it is made with, and who is there to measure it.
 */
@Injectable()
export class BrewFormFacts {
  private readonly session = inject(BREW_SESSION);
  private readonly brew = inject(BrewEntryState);
  private readonly stored = inject(BrewFormSources);
  private readonly devices = inject(BrewFormDevices);
  private readonly beanNames = inject(BrewBeanNames);
  private readonly clock = inject(AppClock);
  private readonly text = appText();
  private readonly language = appLanguage();

  public readonly words = computed<FieldWords>(() => ({
    t: this.text,
    ...this.brew.writing(),
  }));

  /** The same for a day and a time. */
  public readonly dayWords = computed<SourceWords>(() => ({
    t: this.text,
    language: this.language(),
    formats: {
      date: this.text('PREPARATION_LIST_DATE'),
      withYear: this.text('PREPARATION_LIST_DATE_YEAR'),
    },
    now: moment(this.clock.now()),
  }));

  public readonly method = computed(() =>
    storedOne(this.stored.choice().methods, this.brew.method()),
  );
  public readonly mill = computed(() =>
    storedOne(this.stored.choice().mills, this.brew.entry().draft.values.mill),
  );

  /** One for each bean, with what is left of it as long as it is still in its bag. */
  public readonly beans = computed(() => {
    const { beans } = this.stored.choice();
    const { draft, stored } = this.brew.entry();
    const beanOf = (uuid: string) => storedOne(beans, uuid);
    return brewBeanLines(draft.values, {
      beanOf,
      usageOf: this.stored.beanUsageOf,
      titlesOf: (parts) => this.beanNames.partTitles(parts, beanOf),
      isToCome: !stored,
      at: stored ? stored.config.unix_timestamp * 1000 : this.clock.now(),
      t: this.text,
      language: this.language(),
    });
  });

  /** Where the names of what is chosen are looked up. */
  public readonly equipmentSources = computed<EquipmentSources>(() => {
    const { methods, mills } = this.stored.choice();
    return {
      methods,
      mills,
      ...this.stored.equipment(),
      words: this.dayWords(),
    };
  });
  private readonly equipment = computed(() => {
    const { draft, stored, at } = this.brew.entry();
    const sources = this.equipmentSources();
    return {
      chosen: equipmentNames(draft.values, at, sources),
      nothingToChoose: fieldsWithoutChoice(draft.values, !!stored, sources),
      vesselWeight: vesselGrams(
        sources.vessels.find(
          ({ config }) => config.uuid === draft.values.vessel,
        ),
      ),
    };
  });

  /**
   * What its grind size goes by: bean, method, grinder and burrs. A stored brew that names no burrs
   * was ground with those that the grinder came with, a new one has those that are in it now.
   */
  private readonly ground = computed<GrindChoice>(() => {
    const { entry, values } = this.brew.entry().draft;
    const isStored = entry === 'edit' && !values.mill_burr;
    return this.groundWith(isStored ? values.mill : values.mill_burr);
  });

  /** The same with other burrs of a grinder, that of the brew unless another one is given. */
  private groundWith(
    mill_burr: string | undefined,
    mill = this.brew.entry().draft.values.mill,
  ): GrindChoice {
    const { index, mills } = this.stored.choice();
    const { values } = this.brew.entry().draft;
    return grindChoice(
      { ...values, mill, mill_burr },
      { index, openMill: (uuid) => openOne(mills, uuid) },
    );
  }

  /** The grind sizes that were used last with all of that, as stored. */
  public readonly lastGrinds = computed(() =>
    lastGrinds(this.stored.choice().index(), this.ground(), {
      grind: this.brew.entry().draft.values.grind_size,
      scale: this.brew.writing().grindScale,
    }).map(({ value }) => value),
  );

  /** The newest of them, also where it is the one that is set. */
  public readonly lastGrind = computed(
    () =>
      lastGrinds(this.stored.choice().index(), this.ground(), {
        grind: '',
        scale: this.brew.writing().grindScale,
      })[0]?.value,
  );

  /** The newest with the same bean and method on this grinder and its burrs, as it is shown. */
  public lastGrindOn(
    {
      config,
      grind_scale,
    }: DeepReadonly<Pick<IMill, 'config' | 'grind_scale'>>,
    mill_burr: string | undefined,
  ): string {
    const { index } = this.stored.choice();
    const scale = grindScaleOf({ grind_scale });
    const ground = this.groundWith(mill_burr, config.uuid);
    const [last] = lastGrinds(index(), ground, { grind: '', scale });
    return last ? shownGrind(last.value, scale, this.language()) : '';
  }

  /** Every brew with all of that, or with other burrs, worked out as it is asked for. */
  public grindHistory(burr?: string): readonly GroundBrew[] {
    const isEspresso = this.brew.style() === PREPARATION_STYLE_TYPE.ESPRESSO;
    return grindHistory(
      this.stored.choice().index(),
      burr === undefined ? this.ground() : this.groundWith(burr),
      isEspresso,
    );
  }

  /** The bean of the brew that the grind size was filled in from, where that is another one. */
  public readonly beanOfGrind = computed(() =>
    beanOfGrind(this.brew.entry().draft, this.stored.brewOf),
  );

  /** The grinder that a grind size was set for that did not go along with another one. */
  private readonly grindFor = computed(() =>
    grinderOfGrind(this.brew.entry().draft, this.stored.choice()),
  );

  public readonly hasCurve = this.session.hasData;

  public readonly now = computed<FieldViewFacts>(() => {
    const shown = this.brew.shown();
    const grindFor = this.grindFor();
    return {
      entry: this.brew.entry(),
      shown,
      fields: this.brew.fields(),
      state: this.session.state(),
      sources: this.session.sources(),
      workedOut: workedOut(shown, this.brew.style()),
      ...this.equipment(),
      beans: this.beans(),
      ...(grindFor && { grindFor }),
      ticking: new Set(
        Object.keys(this.brew.clocks.running()) as BrewFieldKey[],
      ),
      inReach: this.devices.inReach(),
    };
  });

  /** The same with another entry of the brew, such as the one before its shot was thrown away. */
  public momentOf(entry: BrewEntry, measured: Measured): BrewMoment {
    return momentWith(
      entry,
      measured,
      { facts: this.now(), words: this.words() },
      { choice: this.stored.choice(), equipment: this.equipmentSources() },
    );
  }
}
