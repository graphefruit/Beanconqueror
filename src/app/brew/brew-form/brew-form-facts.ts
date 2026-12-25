import { computed, inject, Injectable } from '@angular/core';

import moment from 'moment';

import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { BrewBeanNames } from '../../../services/brewBeanNames/brew-bean-names';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { brewBeanLines } from '../../../stores/brews/bean-line-rules';
import { openOne, storedOne } from '../../../stores/brews/brew-choice-rules';
import {
  grindChoice,
  otherGrinder,
  type MillSources,
} from '../../../stores/brews/brew-draft-mill-rules';
import { workedOut } from '../../../stores/brews/brew-entry-save-rules';
import type { SourceWords } from '../../../stores/brews/brew-entry-source-rules';
import {
  equipmentNames,
  fieldsWithoutChoice,
} from '../../../stores/brews/brew-equipment-rules';
import type { BrewFieldKey } from '../../../stores/brews/brew-fields';
import type {
  FieldViewFacts,
  FieldWords,
} from '../../../stores/brews/field-view';
import {
  grindHistory,
  lastGrinds,
  type GroundBrew,
} from '../../../stores/brews/grind-step-rules';
import { AppClock } from '../../../stores/core/app-clock';
import { grindScaleOf } from '../../../stores/mills/grind-scale';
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

  private readonly equipment = computed(() => {
    const { methods, mills } = this.stored.choice();
    const { draft, stored, at } = this.brew.entry();
    const sources = {
      methods,
      mills,
      ...this.stored.equipment(),
      words: this.dayWords(),
    };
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

  private readonly millSources = computed<MillSources>(() => {
    const { index, mills } = this.stored.choice();
    return { index, openMill: (uuid) => openOne(mills, uuid) };
  });

  /** The grind sizes that were used last with bean, method, grinder and burrs, as stored. */
  public readonly lastGrinds = computed(() => {
    const { values } = this.brew.entry().draft;
    const sources = this.millSources();
    return lastGrinds(sources.index(), grindChoice(values, sources), {
      grind: values.grind_size,
      scale: this.brew.writing().grindScale,
    }).map(({ value }) => value);
  });

  /** Every brew with bean, method, grinder and burrs of this one, worked out as it is asked for. */
  public grindHistory(): readonly GroundBrew[] {
    const sources = this.millSources();
    const choice = grindChoice(this.brew.entry().draft.values, sources);
    const isEspresso = this.brew.style() === PREPARATION_STYLE_TYPE.ESPRESSO;
    return grindHistory(sources.index(), choice, isEspresso);
  }

  /** The grinder that a grind size was set for that did not go along with another one. */
  private readonly grindFor = computed<FieldViewFacts['grindFor']>(() => {
    const { mills } = this.stored.choice();
    const other = otherGrinder(this.brew.entry().draft, this.millSources());
    const mill = other && storedOne(mills, other.mill);
    return (
      other && {
        ...(mill && { name: mill.name }),
        scale: grindScaleOf(mill),
      }
    );
  });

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
}
