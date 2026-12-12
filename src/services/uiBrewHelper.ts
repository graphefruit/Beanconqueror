import { inject, Injector, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { AssociatedBrewsComponent } from '../app/brew/associated-brews/associated-brews.component';
import { BrewAddComponent } from '../app/brew/brew-add/brew-add.component';
import { BrewChoosePreparationToBrewComponent } from '../app/brew/brew-choose-preparation-to-brew/brew-choose-preparation-to-brew.component';
import { BrewCuppingComponent } from '../app/brew/brew-cupping/brew-cupping.component';
import { BrewDetailComponent } from '../app/brew/brew-detail/brew-detail.component';
import { BrewEditComponent } from '../app/brew/brew-edit/brew-edit.component';
import { BrewRatingComponent } from '../app/brew/brew-rating/brew-rating.component';
import { BrewSortComponent } from '../app/brew/brew-sort/brew-sort.component';
import { Bean } from '../classes/bean/bean';
import { Brew } from '../classes/brew/brew';
import { BrewFlow } from '../classes/brew/brewFlow';
import { BluetoothScale } from '../classes/devices';
import { PressureDevice } from '../classes/devices/pressureBluetoothDevice';
import { Mill } from '../classes/mill/mill';
import { Preparation } from '../classes/preparation/preparation';
import { PreparationDeviceType } from '../classes/preparationDevice';
import { Settings } from '../classes/settings/settings';
import BREW_TRACKING from '../data/tracking/brewTracking';
import { PREPARATION_STYLE_TYPE } from '../enums/preparations/preparationStyleTypes';
import { IBean } from '../interfaces/bean/iBean';
import { IBrew } from '../interfaces/brew/iBrew';
import { IBrewPageSort } from '../interfaces/brew/iBrewPageSort';
import { ICupping } from '../interfaces/cupping/iCupping';
import { IMill } from '../interfaces/mill/iMill';
import { IPreparation } from '../interfaces/preparation/iPreparation';
import { buildBeanUsage } from '../stores/beans/bean-usage.store';
import { BeanStore } from '../stores/beans/bean.store';
import { writeBeansToSave } from '../stores/brews/brew-bean-form-rules';
import {
  beansFromPreviousBrew,
  hasBeanParts,
  normalizeBeanParts,
  repeatBeansState,
} from '../stores/brews/brew-bean-rules';
import { BrewNarrowing } from '../stores/brews/brew-list-rules';
import {
  brewFieldOrder,
  brewFieldVisible,
  BrewSection,
  brewSectionShown,
  managedBrewParameters,
} from '../stores/brews/brew-visibility-rules';
import { cuppingChartValues } from '../stores/cupping/cupping-rules';
import { MillStore } from '../stores/mills/mill.store';
import { PreparationStore } from '../stores/preparations/preparation.store';
import { WaterStore } from '../stores/waters/water.store';
import { CoffeeBluetoothDevicesService } from './coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UIAlert } from './uiAlert';
import { UIAnalytics } from './uiAnalytics';
import { UIBeanHelper } from './uiBeanHelper';
import { UIBeanStorage } from './uiBeanStorage';
import { UIBrewStorage } from './uiBrewStorage';
import { UIHelper } from './uiHelper';
import { UIMillStorage } from './uiMillStorage';
import { UIPreparationStorage } from './uiPreparationStorage';
import { UISettingsStorage } from './uiSettingsStorage';
import { UIToast } from './uiToast';

/**
 * Handles every helping functionalities
 */

interface IEventPayload {
  // Define this interface if not already globally available or imported
  category: string;
  action: string;
  name?: string;
  value?: number;
}
@Service()
export class UIBrewHelper {
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiMillStorage = inject(UIMillStorage);
  private readonly uiPreparationStorage = inject(UIPreparationStorage);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly injector = inject(Injector);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly translate = inject(TranslateService);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly modalController = inject(ModalController);
  private readonly uiHelper = inject(UIHelper);
  private readonly bleManager = inject(CoffeeBluetoothDevicesService);
  private readonly uiToast = inject(UIToast);

  private static instance: UIBrewHelper;

  private canBrewBoolean: boolean = undefined;

  // Set before a brew form or the preparation chooser in front of it is
  // created and reset once it is dismissed
  private brewFormOpen = false;

  private settings: Settings;

  public static getInstance(): UIBrewHelper {
    if (UIBrewHelper.instance) {
      return UIBrewHelper.instance;
    }

    return undefined;
  }
  public static sortBrews(_sortingBrews: Array<Brew>): Array<Brew> {
    const sortedBrews: Array<Brew> = _sortingBrews.sort((obj1, obj2) => {
      if (obj1.config.unix_timestamp < obj2.config.unix_timestamp) {
        return 1;
      }
      if (obj1.config.unix_timestamp > obj2.config.unix_timestamp) {
        return -1;
      }

      return 0;
    });
    return sortedBrews;
  }
  public static sortBrewsASC(_sortingBrews: Array<Brew>): Array<Brew> {
    const sortedBrews: Array<Brew> = _sortingBrews.sort((obj1, obj2) => {
      if (obj1.config.unix_timestamp > obj2.config.unix_timestamp) {
        return 1;
      }
      if (obj1.config.unix_timestamp < obj2.config.unix_timestamp) {
        return -1;
      }

      return 0;
    });
    return sortedBrews;
  }

  constructor() {
    this.uiBeanStorage.attachOnEvent().subscribe(() => {
      this.canBrewBoolean = undefined;
    });
    this.uiMillStorage.attachOnEvent().subscribe(() => {
      this.canBrewBoolean = undefined;
    });
    this.uiPreparationStorage.attachOnEvent().subscribe(() => {
      this.canBrewBoolean = undefined;
    });

    this.uiSettingsStorage.attachOnEvent().subscribe(() => {
      this.settings = this.uiSettingsStorage.getSettings();
    });
    this.settings = this.uiSettingsStorage.getSettings();

    if (UIBrewHelper.instance === undefined) {
      UIBrewHelper.instance = this;
    }
  }

  public fieldVisible(
    _settingsField: boolean,
    _preparationField: boolean,
    _useCustomPreparation: boolean,
  ) {
    return brewFieldVisible(
      _settingsField,
      _preparationField,
      _useCustomPreparation,
    );
  }

  public fieldOrder(
    _settingsOrder: number,
    _preparationOrder: number,
    _useCustomPreparation: boolean,
  ) {
    return brewFieldOrder(
      _settingsOrder,
      _preparationOrder,
      _useCustomPreparation,
    );
  }

  public canBrew(): boolean {
    if (this.canBrewBoolean === undefined || this.canBrewBoolean === false) {
      this.canBrewBoolean =
        this.hasUsableBeans() &&
        this.hasUsablePreparationMethods() &&
        this.hasUsableMills();
    }

    return this.canBrewBoolean;
  }

  public canBrewIfNotShowMessage() {
    if (this.canBrew() === false) {
      this.uiAlert.presentCustomPopover(
        'CANT_START_NEW_BREW_TITLE',
        'CANT_START_NEW_BREW_WHERE_TO_ADD_MESSAGE',
        'UNDERSTOOD',
      );
      return false;
    }
    return true;
  }

  public canImportBrew(): boolean {
    return this.hasUsableBeans() && this.hasUsablePreparationMethods();
  }

  public canImportBrewIfNotShowMessage() {
    if (this.canImportBrew() === false) {
      this.uiAlert.presentCustomPopover(
        'CANT_IMPORT_BREW_TITLE',
        'CANT_IMPORT_BREW_DESCRIPTION',
        'UNDERSTOOD',
      );
      return false;
    }
    return true;
  }

  private hasUsableBeans(): boolean {
    return (
      this.uiBeanStorage.getAllEntries().filter((bean) => !bean.finished)
        .length > 0
    );
  }

  private hasUsablePreparationMethods(): boolean {
    return (
      this.uiPreparationStorage.getAllEntries().filter((e) => !e.finished)
        .length > 0
    );
  }

  private hasUsableMills(): boolean {
    return (
      this.uiMillStorage.getAllEntries().filter((e) => !e.finished).length > 0
    );
  }

  public checkIfBeanPackageIsConsumed(_bean: Bean): boolean {
    const bean: Bean = _bean;
    if (bean.weight > 0) {
      const beanPackageWeight = bean.weight;
      // Stored brews, without building 30,000 instances; a brew of several
      // beans takes only its share of this one.
      const usedWeightCount =
        buildBeanUsage(this.uiBrewStorage.getRawEntries()).get(bean.config.uuid)
          ?.grams ?? 0;

      // 5 grams is threshold
      // If we just got 5 grams left, ask the user if he wants to archive his beans
      if (beanPackageWeight - usedWeightCount <= 5) {
        return true;
      }
    }
    return false;
  }

  public async checkIfBeanPackageIsConsumedTriggerMessageAndArchive(_bean) {
    if (this.checkIfBeanPackageIsConsumed(_bean)) {
      const choice = await this.uiAlert.showConfirm(
        'BEAN_LOOKS_LIKE_CONSUMED',
        undefined,
        true,
      );
      if (choice === 'YES') {
        await UIBeanHelper.getInstance().archiveBeanWithRatingQuestion(_bean);
      }
    }
  }

  /** Whether the beans of a brew let fast repeat brew it as it is. */
  public repeatBeansState(_brew: Brew): 'open' | 'archived' | 'gone' {
    return repeatBeansState(_brew, (_uuid) => {
      const bean: IBean | undefined = this.uiBeanStorage.getByUUID(_uuid);
      return bean;
    });
  }

  /**
   * Returns nothing unless every bean is open and the preparation and the
   * mill still exist: a copy without them would be another brew.
   */
  public copyBrewToRepeat(_brewToCopy: Brew): Brew | undefined {
    const brewPreparation: IPreparation = this.uiPreparationStorage.getByUUID(
      _brewToCopy.method_of_preparation,
    );
    const brewMill: IMill = this.uiMillStorage.getByUUID(_brewToCopy.mill);
    if (
      this.repeatBeansState(_brewToCopy) !== 'open' ||
      !brewPreparation ||
      !brewMill
    ) {
      return undefined;
    }

    const repeatBrew: Brew = new Brew();
    const beans = beansFromPreviousBrew(
      _brewToCopy,
      { bean_type: true, grind_weight: true, bean_weight_in: true },
      () => true,
    );
    repeatBrew.bean = beans?.bean ?? '';
    repeatBrew.grind_size = _brewToCopy.grind_size;

    repeatBrew.grind_weight = _brewToCopy.grind_weight;

    if (!brewPreparation.finished) {
      repeatBrew.method_of_preparation = brewPreparation.config.uuid;
    }

    if (!brewMill.finished) {
      repeatBrew.mill = brewMill.config.uuid;
    }
    repeatBrew.mill_timer = _brewToCopy.mill_timer;
    repeatBrew.mill_timer_milliseconds = _brewToCopy.mill_timer_milliseconds;
    repeatBrew.mill_speed = _brewToCopy.mill_speed;
    repeatBrew.pressure_profile = _brewToCopy.pressure_profile;
    repeatBrew.brew_temperature = _brewToCopy.brew_temperature;
    repeatBrew.brew_temperature_time = _brewToCopy.brew_temperature_time;
    repeatBrew.brew_temperature_time_milliseconds =
      _brewToCopy.brew_temperature_time_milliseconds;
    repeatBrew.brew_time = _brewToCopy.brew_time;
    repeatBrew.brew_time_milliseconds = _brewToCopy.brew_time_milliseconds;
    repeatBrew.brew_quantity = _brewToCopy.brew_quantity;
    repeatBrew.brew_quantity_type = _brewToCopy.brew_quantity_type;
    repeatBrew.coffee_type = _brewToCopy.coffee_type;
    repeatBrew.coffee_concentration = _brewToCopy.coffee_concentration;
    repeatBrew.coffee_first_drip_time = _brewToCopy.coffee_first_drip_time;
    repeatBrew.coffee_first_drip_time_milliseconds =
      _brewToCopy.coffee_first_drip_time_milliseconds;
    repeatBrew.coffee_blooming_time = _brewToCopy.coffee_blooming_time;
    repeatBrew.coffee_blooming_time_milliseconds =
      _brewToCopy.coffee_blooming_time_milliseconds;
    repeatBrew.rating = _brewToCopy.rating;
    repeatBrew.note = _brewToCopy.note;

    repeatBrew.method_of_preparation_tools = [];
    const repeatTools = _brewToCopy.method_of_preparation_tools;
    for (const id of repeatTools) {
      const tool = _brewToCopy
        .getPreparation()
        .tools.find((e) => e.config.uuid === id);
      // Tools stored before the archive existed carry no flag
      if (tool && !tool.archived) {
        repeatBrew.method_of_preparation_tools.push(tool.config.uuid);
      }
    }
    repeatBrew.tds = _brewToCopy.tds;
    repeatBrew.brew_beverage_quantity = _brewToCopy.brew_beverage_quantity;
    repeatBrew.brew_beverage_quantity_type =
      _brewToCopy.brew_beverage_quantity_type;
    repeatBrew.water = _brewToCopy.water;
    repeatBrew.bean_weight_in = _brewToCopy.bean_weight_in;
    repeatBrew.vessel_weight = _brewToCopy.vessel_weight;
    repeatBrew.vessel_name = _brewToCopy.vessel_name;
    repeatBrew.flow_profile = '';

    if (beans?.parts) {
      Object.assign(repeatBrew, normalizeBeanParts(beans.parts));
    }

    if (
      _brewToCopy.preparationDeviceBrew &&
      _brewToCopy.preparationDeviceBrew.type &&
      _brewToCopy.preparationDeviceBrew.type !== PreparationDeviceType.NONE
    ) {
      repeatBrew.preparationDeviceBrew = this.uiHelper.cloneData(
        _brewToCopy.preparationDeviceBrew,
      );
    }

    return repeatBrew;
  }

  public logUsedBrewParameters(_brew: Brew) {
    const settingsObj: Settings = this.uiSettingsStorage.getSettings();
    let checkData: Settings | Preparation;
    const preparationName = _brew.getPreparation().name;
    const customParameters =
      _brew.getPreparation().use_custom_parameters === true;
    const eventsToTrack: IEventPayload[] = [
      {
        category: BREW_TRACKING.TITLE,
        action: BREW_TRACKING.ACTIONS.CUSTOM_PARAMETERS,
        name: customParameters ? 'YES' : 'NO',
      },
    ];

    if (customParameters) {
      checkData = _brew.getPreparation();
    } else {
      checkData = settingsObj;
    }

    const scaleDevice: BluetoothScale = this.bleManager.getScale();
    if (!!scaleDevice) {
      eventsToTrack.push({
        category: BREW_TRACKING.TITLE,
        action: BREW_TRACKING.ACTIONS.PARAMETER_USED + '_' + preparationName,
        name: 'SCALE_DEVICE' + '_' + scaleDevice.device_name,
      });
    }

    if (_brew.getPreparation().style_type === PREPARATION_STYLE_TYPE.ESPRESSO) {
      const pressureDevice: PressureDevice =
        this.bleManager.getPressureDevice();
      if (!!pressureDevice) {
        eventsToTrack.push({
          category: BREW_TRACKING.TITLE,
          action: BREW_TRACKING.ACTIONS.PARAMETER_USED + '_' + preparationName,
          name: 'PRESSURE_DEVICE' + '_' + pressureDevice.device_name,
        });
      }
    }

    const keys = Object.keys(checkData.manage_parameters);
    for (const key of keys) {
      if (checkData.manage_parameters[key] === true) {
        eventsToTrack.push({
          category: BREW_TRACKING.TITLE,
          action: BREW_TRACKING.ACTIONS.PARAMETER_USED + '_' + preparationName,
          name: key,
        });
      }
    }

    this.uiAnalytics.trackBulkEvents(eventsToTrack);
  }

  public cleanInvisibleBrewData(brew: Brew) {
    const parameters = managedBrewParameters(
      brew.getPreparation(),
      this.uiSettingsStorage.getSettings(),
    );

    const mill: Mill = brew.getMill();
    // The parts of several beans hold their weights also when a weight is
    // hidden; the totals follow from them.
    const severalBeans = hasBeanParts(brew);

    if (!parameters.grind_size) {
      brew.grind_size = '';
    }
    if (!parameters.grind_weight && !severalBeans) {
      brew.grind_weight = 0;
    }

    if (!mill.has_timer || !parameters.mill_timer) {
      brew.mill_timer = 0;
      brew.mill_timer_milliseconds = 0;
    }
    if (!mill.has_adjustable_speed || !parameters.mill_speed) {
      brew.mill_speed = 0;
    }
    if (!parameters.pressure_profile) {
      brew.pressure_profile = '';
    }
    if (!parameters.brew_temperature) {
      brew.brew_temperature = 0;
    }
    if (!parameters.brew_temperature_time) {
      brew.brew_temperature_time = 0;
      brew.brew_temperature_time_milliseconds = 0;
    }
    if (!parameters.brew_time) {
      brew.brew_time = 0;
      brew.brew_time_milliseconds = 0;
    }

    if (!parameters.brew_quantity) {
      brew.brew_quantity = 0;
    }
    if (!parameters.coffee_type) {
      brew.coffee_type = '';
    }
    if (!parameters.coffee_concentration) {
      brew.coffee_concentration = '';
    }
    if (!parameters.coffee_first_drip_time) {
      brew.coffee_first_drip_time = 0;
      brew.coffee_first_drip_time_milliseconds = 0;
    }
    if (!parameters.coffee_blooming_time) {
      brew.coffee_blooming_time = 0;
      brew.coffee_blooming_time_milliseconds = 0;
    }

    if (!parameters.rating) {
      brew.rating = 0;
    }
    if (!parameters.note) {
      brew.note = '';
    }
    if (!parameters.tds) {
      brew.tds = 0;
    }
    if (!parameters.brew_beverage_quantity) {
      brew.brew_beverage_quantity = 0;
    }
    if (!parameters.method_of_preparation_tool) {
      brew.method_of_preparation_tools = [];
    }
    if (!parameters.water) {
      brew.water = '';
    }
    if (!parameters.bean_weight_in && !severalBeans) {
      brew.bean_weight_in = 0;
    }
    if (!parameters.vessel) {
      brew.vessel_name = '';
      brew.vessel_weight = 0;
    }
    writeBeansToSave(brew);
  }

  public showSectionAfterBrew(_preparation: Preparation): boolean {
    return this.showSection('after', _preparation);
  }

  public showSectionWhileBrew(_preparation: Preparation): boolean {
    return this.showSection('while', _preparation);
  }

  public showSectionBeforeBrew(_preparation: Preparation): boolean {
    return this.showSection('before', _preparation);
  }

  private showSection(_section: BrewSection, _preparation: Preparation) {
    return brewSectionShown(
      _section,
      managedBrewParameters(_preparation, this.settings),
    );
  }

  public showCupping(_data: Brew): boolean {
    return (
      _data.cupping.dry_fragrance > 0 ||
      _data.cupping.wet_aroma > 0 ||
      _data.cupping.brightness > 0 ||
      _data.cupping.flavor > 0 ||
      _data.cupping.body > 0 ||
      _data.cupping.finish > 0 ||
      _data.cupping.sweetness > 0 ||
      _data.cupping.clean_cup > 0 ||
      _data.cupping.complexity > 0 ||
      _data.cupping.uniformity > 0
    );
  }

  public getCuppingChartData(_data: Brew | ICupping) {
    const data: ICupping = _data instanceof Brew ? _data.cupping : _data;
    const cuppingData = {
      labels: [
        this.translate.instant('CUPPING_SCORE_DRY_FRAGRANCE'),
        this.translate.instant('CUPPING_SCORE_WET_AROMA'),
        this.translate.instant('CUPPING_SCORE_BRIGHTNESS'),
        this.translate.instant('CUPPING_SCORE_FLAVOR'),
        this.translate.instant('CUPPING_SCORE_BODY'),
        this.translate.instant('CUPPING_SCORE_FINISH'),
        this.translate.instant('CUPPING_SCORE_SWEETNESS'),
        this.translate.instant('CUPPING_SCORE_CLEAN_CUP'),
        this.translate.instant('CUPPING_SCORE_COMPLEXITY'),
        this.translate.instant('CUPPING_SCORE_UNIFORMITY'),
      ],
      datasets: [
        {
          fillColor: 'rgba(220,220,220,0.5)',
          strokeColor: 'rgba(220,220,220,1)',
          pointColor: 'rgba(220,220,220,1)',
          pointStrokeColor: '#fff',
          data: cuppingChartValues(data),
        },
      ],
    };
    const chartOptions = {
      responsive: true,
      title: {
        display: false,
        text: '',
      },
      plugins: {
        legend: false,
        tooltip: false,
      },

      scale: {
        beginAtZero: true,
        max: 10,
        min: 0,
        step: 0.1,
      },
      tooltips: {
        // Disable the on-canvas tooltip
        enabled: false,
      },
      maintainAspectRatio: true,
      aspectRatio: 1,
    };
    const cuppingElementData = {
      type: 'radar',
      data: cuppingData,
      options: chartOptions,
    };
    return cuppingElementData;
  }

  /**
   * Quick actions, NFC tags and links can ask for a new brew while a brew form
   * is still open. Both forms would save on BREW_AUTOMATIC_SAVE and close on
   * CLOSE_BREW_SCREEN, so the open one is kept and no second one is opened.
   * The preparation chooser counts as an open form, as the form follows it.
   */
  public canOpenBrewFormIfNotShowMessage(): boolean {
    if (this.brewFormOpen) {
      void this.uiToast.showInfoToast('TOAST_BREW_ALREADY_OPEN');
      return false;
    }
    return true;
  }

  /** Resolves to false when the form was not opened. */
  private async openBrewForm(
    _componentProps?: Record<string, unknown>,
  ): Promise<boolean> {
    if (!this.canOpenBrewFormIfNotShowMessage()) {
      return false;
    }
    this.brewFormOpen = true;
    try {
      const modal = await this.modalController.create({
        component: BrewAddComponent,
        id: BrewAddComponent.COMPONENT_ID,
        componentProps: _componentProps,
      });
      // Listen before presenting, else a dismiss during the opening is missed
      const willDismiss = modal.onWillDismiss();
      await modal.present();
      await willDismiss;
    } finally {
      this.brewFormOpen = false;
    }
    return true;
  }

  /**
   * Resolves once the form is closed, to false when it was not opened, so a
   * caller that navigates afterwards can leave the user where they are.
   */
  public async addBrew(): Promise<boolean> {
    return this.canBrewIfNotShowMessage() && (await this.openBrewForm());
  }

  public async addBrewWithPresetBean(_bean) {
    if (this.canBrewIfNotShowMessage()) {
      await this.openBrewForm({ bean_preset: _bean });
    }
  }

  /** A new brew with `_preparation` chosen, as after the chooser. */
  public async addBrewWithPreparation(_preparation: Preparation) {
    if (this.canBrewIfNotShowMessage()) {
      await this.openBrewForm({ loadSpecificLastPreparation: _preparation });
    }
  }

  public async addBrewFromVisualizerWithGraph(_brewFlow: BrewFlow) {
    if (this.canBrewIfNotShowMessage()) {
      await this.openBrewForm({ brew_flow_preset: _brewFlow });
    }
  }
  private findBeanByInternalShareCode(internalBeanShareCode: string) {
    const allEntries = this.uiBeanStorage.getAllEntries();
    const bean = allEntries.find(
      (b) => b.internal_share_code === internalBeanShareCode,
    );
    return bean;
  }
  public async startBrewForBeanByInternalShareCode(
    internalBeanShareCode: string,
  ) {
    const bean = this.findBeanByInternalShareCode(internalBeanShareCode);
    if (bean) {
      await this.addBrewWithPresetBean(bean);
    }
  }

  public async startBrewAndChoosePreparationMethodForBeanByInternalShareCode(
    internalBeanShareCode: string,
  ) {
    const bean = this.findBeanByInternalShareCode(internalBeanShareCode);
    if (bean) {
      await this.choosePreparationMethodAndStartBrew(bean);
    }
  }

  public async repeatLastBrewForBeanByInternalShareCode(
    internalBeanShareCode: string,
  ) {
    const bean = this.findBeanByInternalShareCode(internalBeanShareCode);
    if (bean) {
      const beanHelper = UIBeanHelper.getInstance();
      let associatedBrews: Array<Brew> = beanHelper
        ? beanHelper.getAllBrewsForThisBean(bean.config.uuid)
        : [];
      associatedBrews = associatedBrews.filter(
        (e) =>
          e.getBean().finished === false &&
          e.getMill().finished === false &&
          e.getPreparation().finished === false,
      );
      if (associatedBrews.length > 0) {
        associatedBrews = UIBrewHelper.sortBrews(associatedBrews);
        await this.repeatBrew(associatedBrews[0]);
      } else {
        await this.addBrewWithPresetBean(bean);
      }
    }
  }

  public async repeatBrew(_brew: Brew) {
    await this.openBrewForm({ brew_template: _brew });
  }
  public async longPressAddBrew() {
    if (this.canBrewIfNotShowMessage()) {
      await this.choosePreparationMethodAndStartBrew();
    }
  }

  public async choosePreparationMethodAndStartBrew(
    _presetBean: Bean = undefined,
  ) {
    if (!this.canOpenBrewFormIfNotShowMessage()) {
      return;
    }
    this.uiAnalytics.trackEvent(
      BREW_TRACKING.TITLE,
      BREW_TRACKING.ACTIONS.LONG_PRESS_ADD,
    );
    // Two NFC scans or links in a row would stack two choosers.
    this.brewFormOpen = true;
    let chosen: { preparation?: Preparation } | undefined;
    try {
      const modal = await this.modalController.create({
        component: BrewChoosePreparationToBrewComponent,
        id: BrewChoosePreparationToBrewComponent.COMPONENT_ID,
        cssClass: 'popover-actions',
        backdropDismiss: false,
        breakpoints: [0, 1],
        // One sheet size only: the drag handle cannot change anything, so it stays
        // out of the tab order (Ionic 9 makes it a keyboard stop by default).
        handleBehavior: 'none',
        initialBreakpoint: 1,
      });
      //A hack - when the user long-presses to upen op the modal, the backdrop would be "triggered" by removing the thumb, and the menu would dismiss directly.
      //Therefore give some time and enable dismiss then again.
      setTimeout(() => {
        modal.backdropDismiss = true;
      }, 3000);
      // Listen before presenting, else a dismiss during the opening is missed
      const willDismiss = modal.onWillDismiss<{ preparation?: Preparation }>();
      await modal.present();
      chosen = (await willDismiss).data;
    } finally {
      this.brewFormOpen = false;
    }
    if (chosen?.preparation) {
      const compProps = {
        loadSpecificLastPreparation: chosen.preparation,
      };

      if (_presetBean) {
        compProps['bean_preset'] = _presetBean;
      }
      await this.openBrewForm(compProps);
    }
  }
  public async editBrew(_brew: Brew): Promise<Brew> {
    const promise: Promise<Brew> = new Promise(async (resolve, reject) => {
      const modal = await this.modalController.create({
        component: BrewEditComponent,
        id: BrewEditComponent.COMPONENT_ID,
        componentProps: { brew: _brew },
      });
      await modal.present();
      await modal.onWillDismiss();

      const iBrew: IBrew = this.uiBrewStorage.getByUUID(_brew.config.uuid);
      const returningBrew: Brew = new Brew();
      returningBrew.initializeByObject(iBrew);
      resolve(returningBrew);
    });
    return promise;
  }
  public async rateBrew(_brew: Brew): Promise<void> {
    const modal = await this.modalController.create({
      cssClass: 'popover-actions',
      component: BrewRatingComponent,
      id: BrewRatingComponent.COMPONENT_ID,
      componentProps: { brew: _brew },
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 0.75,
    });
    await modal.present();
    await modal.onWillDismiss();
  }
  public async detailBrew(_brew: Brew) {
    const modal = await this.modalController.create({
      component: BrewDetailComponent,
      id: BrewDetailComponent.COMPONENT_ID,
      componentProps: { brew: _brew },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async cupBrew(_brew: Brew) {
    const modal = await this.modalController.create({
      component: BrewCuppingComponent,
      id: BrewCuppingComponent.COMPONENT_ID,
      componentProps: { brew: _brew },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async showSort(_sort: IBrewPageSort) {
    const brewSort: IBrewPageSort = this.uiHelper.cloneData(_sort);

    const modal = await this.modalController.create({
      component: BrewSortComponent,
      componentProps: { brew_sort: brewSort },
      id: BrewSortComponent.COMPONENT_ID,
      cssClass: 'popover-actions',
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 1,
    });
    await modal.present();
    const modalData = await modal.onWillDismiss();
    if (modalData?.data?.brew_sort !== undefined) {
      return modalData.data.brew_sort;
    } else {
      return undefined;
    }
  }

  /**
   *
   * @param _uuid - the uuid of the bean, preparation or mill
   * @param type - bean, preparation, mill
   */
  /**
   * The brews of a bean, grinder, method or water; those of a grinder may
   * be narrowed to a bean, preparation and burrs, named by `label` on the
   * chip that removes the narrowing.
   */
  public async showAssociatedBrews(
    _uuid: string,
    _type: string,
    narrowed?: { narrowing: BrewNarrowing; label: string },
  ) {
    const name = this.entriesOf(_type)().find(
      (entry) => entry.config.uuid === _uuid,
    )?.name;
    const modal = await this.modalController.create({
      component: AssociatedBrewsComponent,
      id: AssociatedBrewsComponent.COMPONENT_ID,
      componentProps: {
        uuid: _uuid,
        type: _type,
        ...(narrowed
          ? { narrowing: narrowed.narrowing, narrowLabel: narrowed.label }
          : {}),
      },
      // The title only says "Brews"; a screen reader tells whose they are.
      htmlAttributes:
        typeof name === 'string' && name !== ''
          ? {
              'aria-label': this.translate.instant('A11Y.BREWS_OF', { name }),
            }
          : undefined,
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  /**
   * The stored beans, mills, methods or waters named by `_type`. Each store
   * is created with its first use, not with this helper at app start.
   */
  private entriesOf(_type: string): () => readonly {
    readonly config: { readonly uuid: string };
    readonly name: string;
  }[] {
    switch (_type) {
      case 'preparation':
        return this.injector.get(PreparationStore).entries;
      case 'mill':
        return this.injector.get(MillStore).entries;
      case 'water':
        return this.injector.get(WaterStore).entries;
      default:
        return this.injector.get(BeanStore).entries;
    }
  }
}
