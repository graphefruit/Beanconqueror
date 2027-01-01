import { computed, inject, Injectable, Signal } from '@angular/core';

import type { SuggestedBrewField } from '../../../brew-session/rules/brewSuggestions';
import type { ClockPace } from '../../../brew-session/session-clock';
import { BeanSortFilterHelperService } from '../../../services/beanSortFilterHelper/bean-sort-filter-helper.service';
import { appLanguage } from '../../../services/i18n/app-language';
import { noBeanFilter } from '../../../stores/beans/bean-sheet-rules';
import {
  BeanUsageStore,
  type BeanUsage,
} from '../../../stores/beans/bean-usage.store';
import {
  BeanStore,
  readOnlyLegacyBean,
} from '../../../stores/beans/bean.store';
import type { ChoiceSources } from '../../../stores/brews/brew-choice-rules';
import type { OpenSources } from '../../../stores/brews/brew-entry-open-rules';
import type { EquipmentSources } from '../../../stores/brews/brew-equipment-rules';
import { BrewPrefillStore } from '../../../stores/brews/brew-prefill.store';
import { BrewTextsStore } from '../../../stores/brews/brew-texts.store';
import type { EquipmentUsage } from '../../../stores/brews/brew-usage-rules';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import type { FieldWriting } from '../../../stores/brews/field-text-rules';
import { MillStore } from '../../../stores/mills/mill.store';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { msDigitsOf } from '../../../stores/settings/settings-view-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import {
  recentVesselUuids,
  vesselOfMethod,
} from '../../../stores/vessels/vessel-choice-rules';
import { VesselStore } from '../../../stores/vessels/vessel.store';
import { WaterStore } from '../../../stores/waters/water.store';
import { storedReferenceOf } from './reference-curve';

/** What the rules of a brew ask of all that is stored. */
export interface FormSources {
  readonly settings: SettingsStore['settings'];
  readonly choice: Signal<ChoiceSources>;
  readonly curveOf: OpenSources['curveOf'];
  /** The stored brews of a method. */
  readonly brewsOf: (method: string) => readonly unknown[];
  readonly brewsWithBean: (bean: string) => readonly unknown[];
  readonly brewOf: (uuid: string) => unknown;
  readonly millUsage: () => ReadonlyMap<string, EquipmentUsage>;
  readonly equipment: Signal<Pick<EquipmentSources, 'waters' | 'vessels'>>;
  readonly beanUsageOf: (uuid: string) => BeanUsage | undefined;
  /** What earlier brews hold in a field of free text, the newest first. */
  readonly textsOf: (field: SuggestedBrewField) => readonly string[];
  readonly writing: Signal<Omit<FieldWriting, 'grindScale'>>;
  readonly pace: Signal<ClockPace>;
}

/** The same from the stores of the app: only here the form of a brew reads them for its rules. */
@Injectable()
export class BrewFormSources implements FormSources {
  private readonly beans = inject(BeanStore);
  private readonly methods = inject(PreparationStore);
  private readonly mills = inject(MillStore);
  private readonly vessels = inject(VesselStore);
  private readonly waters = inject(WaterStore);
  private readonly usage = inject(BrewUsageStore);
  private readonly beanUsage = inject(BeanUsageStore);
  private readonly prefill = inject(BrewPrefillStore);
  private readonly texts = inject(BrewTextsStore).texts;
  private readonly beanSort = inject(BeanSortFilterHelperService);
  private readonly language = appLanguage();

  public readonly settings = inject(SettingsStore).settings;

  public readonly choice = computed<ChoiceSources>(() => ({
    settings: this.settings(),
    beans: this.beans.entries(),
    methods: this.methods.entries(),
    mills: this.mills.entries(),
    asListed: (beans) => this.asListed(beans),
    methodUsage: this.usage.byPreparation,
    index: this.prefill.index,
    vesselOf: (method) =>
      vesselOfMethod(
        recentVesselUuids(this.brewsOf(method)),
        this.vessels.entries(),
      ),
  }));

  public readonly writing = computed(() => ({
    language: this.language(),
    msDigits: msDigitsOf(this.settings()),
    grindAsNumber: this.settings().use_numeric_keyboard_for_grind_size,
  }));

  public readonly pace = computed<ClockPace>(() =>
    this.settings().brew_milliseconds
      ? { tickMs: 10, withMilliseconds: true }
      : { tickMs: 1000, withMilliseconds: false },
  );

  public readonly curveOf = storedReferenceOf();

  public readonly brewsOf = (method: string) =>
    this.usage.storedBrewsOf('method_of_preparation', method);
  public readonly brewsWithBean = (bean: string) =>
    this.usage.storedBrewsOf('bean', bean);
  public readonly brewOf = (uuid: string) => this.usage.storedBrew(uuid);

  public readonly millUsage = this.usage.byMill;

  public readonly equipment = computed(() => ({
    waters: this.waters.entries(),
    vessels: this.vessels.entries(),
  }));

  public readonly beanUsageOf = (uuid: string) =>
    this.beanUsage.usage().get(uuid);

  public readonly textsOf = (field: SuggestedBrewField) => this.texts[field]();

  /** In the sort of the list of open beans, whatever is filtered there. */
  private asListed(
    beans: Parameters<ChoiceSources['asListed']>[0],
  ): ReturnType<ChoiceSources['asListed']> {
    const { bean_sort, bean_rating } = this.settings();
    return this.beanSort.initializeBeansView(
      'open',
      beans.map(readOnlyLegacyBean),
      '',
      bean_sort.OPEN,
      noBeanFilter(bean_rating),
      bean_rating,
    );
  }
}
