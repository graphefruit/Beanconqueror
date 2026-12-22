import { inject, Injector, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { BeanArchiveFlow } from '../app/beans/bean-archive/bean-archive-flow';
import { AssociatedBrewsComponent } from '../app/brew/associated-brews/associated-brews.component';
import { BrewChoosePreparationToBrewComponent } from '../app/brew/brew-choose-preparation-to-brew/brew-choose-preparation-to-brew.component';
import { BrewRatingComponent } from '../app/brew/brew-rating/brew-rating.component';
import { CuppingPageComponent } from '../app/cupping/cupping-page/cupping-page.component';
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
import { IMill } from '../interfaces/mill/iMill';
import { IPreparation } from '../interfaces/preparation/iPreparation';
import { emptyBagLeft } from '../stores/beans/bean-archive-rules';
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
  brewFieldVisible,
  clearsHiddenValue,
  managedBrewParameters,
  MeasuredBrewField,
} from '../stores/brews/brew-visibility-rules';
import { languageTag } from '../stores/core/number-text';
import { MillStore } from '../stores/mills/mill.store';
import { PreparationStore } from '../stores/preparations/preparation.store';
import { VesselStore } from '../stores/vessels/vessel.store';
import { WaterStore } from '../stores/waters/water.store';
import { CoffeeBluetoothDevicesService } from './coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { ScreenLoader } from './screenLoader/screen-loader.service';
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
  private readonly screens = inject(ScreenLoader);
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
    return this.beanPackageLeft(_bean) !== undefined;
  }

  /**
   * After a brew left at most 5 g in the bag of the bean: the archive sheet
   * with the rest, unless it was asked at this weight of the bag before.
   */
  public async checkIfBeanPackageIsConsumedTriggerMessageAndArchive(
    _bean: Bean,
  ): Promise<void> {
    const left = this.beanPackageLeft(_bean);
    if (left !== undefined) {
      await this.injector.get(BeanArchiveFlow).archiveEmpty(_bean, left);
    }
  }

  /** The grams left when the bag looks used up (`emptyBagLeft`). */
  private beanPackageLeft(_bean: Bean): number | undefined {
    // Stored brews, without building 30,000 instances; a brew of several
    // beans takes only its share of this one.
    return emptyBagLeft(
      Number(_bean.weight),
      buildBeanUsage(this.uiBrewStorage.getRawEntries()).get(_bean.config.uuid)
        ?.grams ?? 0,
    );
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
    repeatBrew.vessel = _brewToCopy.vessel;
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

  /**
   * Empties the values of fields that are switched off, except the times and
   * quantities in `kept` (see `clearsHiddenValue`).
   */
  public cleanInvisibleBrewData(
    brew: Brew,
    kept: ReadonlySet<MeasuredBrewField> = new Set(),
  ) {
    const parameters = managedBrewParameters(
      brew.getPreparation(),
      this.uiSettingsStorage.getSettings(),
    );
    const clears = (key: MeasuredBrewField) =>
      clearsHiddenValue(parameters, key, kept);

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
    if (clears('brew_temperature_time')) {
      brew.brew_temperature_time = 0;
      brew.brew_temperature_time_milliseconds = 0;
    }
    if (clears('brew_time')) {
      brew.brew_time = 0;
      brew.brew_time_milliseconds = 0;
    }

    if (clears('brew_quantity')) {
      brew.brew_quantity = 0;
    }
    if (!parameters.coffee_type) {
      brew.coffee_type = '';
    }
    if (!parameters.coffee_concentration) {
      brew.coffee_concentration = '';
    }
    if (clears('coffee_first_drip_time')) {
      brew.coffee_first_drip_time = 0;
      brew.coffee_first_drip_time_milliseconds = 0;
    }
    if (clears('coffee_blooming_time')) {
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
    if (clears('brew_beverage_quantity')) {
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
      brew.vessel = '';
    }
    writeBeansToSave(brew);
  }

  /**
   * The brew form, edit and detail load when first opened, so the start
   * bundle leaves them out. The app calls this after its first frame, so the
   * first tap on "Brew" does not wait for the form's code.
   */
  public loadBrewForm() {
    return import('../app/brew/brew-add/brew-add.component');
  }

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
      const form = await this.screens.load(() => this.loadBrewForm());
      if (!form) {
        return false;
      }
      const { BrewAddComponent } = form;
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
    const loaded = await this.screens.load(
      () => import('../app/brew/brew-edit/brew-edit.component'),
    );
    if (!loaded) {
      return _brew;
    }
    const { BrewEditComponent } = loaded;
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
    return returningBrew;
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
    const loaded = await this.screens.load(
      () => import('../app/brew/brew-detail/brew-detail.component'),
    );
    if (!loaded) {
      return;
    }
    const { BrewDetailComponent } = loaded;
    const modal = await this.modalController.create({
      component: BrewDetailComponent,
      id: BrewDetailComponent.COMPONENT_ID,
      cssClass: 'bq-detail-modal',
      componentProps: { brew: _brew },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async cupBrew(_brew: Brew) {
    this.uiAnalytics.trackEvent(
      BREW_TRACKING.TITLE,
      BREW_TRACKING.ACTIONS.CUPPING,
    );
    const at = Number(_brew.config.unix_timestamp);
    const day = at
      ? new Date(at * 1000).toLocaleDateString(
          languageTag(this.translate.getCurrentLang() || 'en'),
          { day: 'numeric', month: 'short' },
        )
      : '';
    const parts = [_brew.getBean()?.name, _brew.getPreparation()?.name, day];
    await CuppingPageComponent.open(this.modalController, {
      kind: 'brew',
      uuid: _brew.config.uuid,
      context: parts.filter(Boolean).join(' · '),
    });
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
      case 'vessel':
        return this.injector.get(VesselStore).entries;
      default:
        return this.injector.get(BeanStore).entries;
    }
  }
}
