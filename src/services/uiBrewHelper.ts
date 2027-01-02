import { inject, Injector, Service, type Type } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { BeanArchiveFlow } from '../app/beans/bean-archive/bean-archive-flow';
import { AssociatedBrewsComponent } from '../app/brew/associated-brews/associated-brews.component';
import { BrewChoosePreparationToBrewComponent } from '../app/brew/brew-choose-preparation-to-brew/brew-choose-preparation-to-brew.component';
import { BrewRatingComponent } from '../app/brew/brew-rating/brew-rating.component';
import {
  asksToKeep,
  needsSetup,
  newBrewPage,
  storedBrewPage,
} from '../app/brew/brew-screens';
import { CuppingPageComponent } from '../app/cupping/cupping-page/cupping-page.component';
import type { Suppliers } from '../brew-session/rules/measure-sources';
import { Bean } from '../classes/bean/bean';
import { Brew } from '../classes/brew/brew';
import { BrewFlow } from '../classes/brew/brewFlow';
import { BluetoothScale } from '../classes/devices';
import { sleep } from '../classes/devices/common/util';
import { PressureDevice } from '../classes/devices/pressureBluetoothDevice';
import { Preparation } from '../classes/preparation/preparation';
import { PreparationDeviceType } from '../classes/preparationDevice';
import { Settings } from '../classes/settings/settings';
import BREW_TRACKING from '../data/tracking/brewTracking';
import { IBean } from '../interfaces/bean/iBean';
import { IBrew } from '../interfaces/brew/iBrew';
import { IMill } from '../interfaces/mill/iMill';
import { IPreparation } from '../interfaces/preparation/iPreparation';
import { emptyBagLeft } from '../stores/beans/bean-archive-rules';
import { buildBeanUsage } from '../stores/beans/bean-usage.store';
import { BeanStore } from '../stores/beans/bean.store';
import { writeBeansToSave } from '../stores/brews/brew-bean-form-rules';
import { repeatBeansState } from '../stores/brews/brew-bean-rules';
import {
  draftFrom,
  emptiedOnSave,
  takenMachine,
  writeValues,
} from '../stores/brews/brew-draft-rules';
import { BrewNarrowing } from '../stores/brews/brew-list-rules';
import { prefillIndex } from '../stores/brews/brew-prefill-index';
import { BrewPrefillStore } from '../stores/brews/brew-prefill.store';
import { BrewRecordings } from '../stores/brews/brew-recordings';
import {
  brewFieldVisible,
  managedBrewParameters,
  MeasuredBrewField,
} from '../stores/brews/brew-visibility-rules';
import { OpenQuestions } from '../stores/brews/open-questions';
import { remindersOf } from '../stores/brews/reminder-rules';
import { languageTag } from '../stores/core/number-text';
import { missingSetup, SetupStep } from '../stores/home/home-rules';
import { MillStore } from '../stores/mills/mill.store';
import { PreparationStore } from '../stores/preparations/preparation.store';
import { VesselStore } from '../stores/vessels/vessel.store';
import { WaterStore } from '../stores/waters/water.store';
import { BrewSetup } from './brew-setup.service';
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

/** A page that opens as a dialog, by whose id it is closed again. */
type DialogPage = Type<unknown> & { readonly COMPONENT_ID: string };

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
  private readonly recordings = inject(BrewRecordings);
  private readonly questions = inject(OpenQuestions);
  private readonly brewSetup = inject(BrewSetup);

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
    this.canBrewBoolean ||= this.missing().length === 0;
    return this.canBrewBoolean;
  }

  /** What a brew still needs, in the order that Home sets it up in. */
  private missing(): SetupStep[] {
    return missingSetup({
      bean: this.hasUsableBeans(),
      preparation: this.hasUsablePreparationMethods(),
      mill: this.hasUsableMills(),
    });
  }

  /** Where a brew cannot begin, the user is told what is missing and led there. */
  public canBrewIfNotShowMessage(): boolean {
    if (this.canBrew()) {
      return true;
    }
    // Nobody is led away from a form that is open, or from a shot.
    if (this.canOpenBrewFormIfNotShowMessage()) {
      void this.brewSetup.ask(this.missing());
    }
    return false;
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

  /**
   * After a brew of these beans: the archive sheet for each in stock whose bag
   * looks used up now (`emptyBagLeft`), unless it was asked at this weight before.
   */
  public async askAboutEmptiedBags(beans: readonly Bean[]): Promise<boolean> {
    // Stored brews, without building 30,000 instances; a brew of several
    // beans takes only its share of each.
    const usage = buildBeanUsage(this.uiBrewStorage.getRawEntries());
    const inStock = beans.filter((bean) => bean && !bean.finished);
    const bags = new Map(inStock.map((bean) => [bean.config.uuid, bean]));
    const emptied = [...bags].flatMap(([uuid, bean]) => {
      const used = usage.get(uuid)?.grams ?? 0;
      const left = emptyBagLeft(Number(bean.weight), used);
      return left === undefined ? [] : [{ bean, left }];
    });
    return (
      emptied.length > 0 &&
      (await this.injector
        .get(BeanArchiveFlow)
        .archiveEmptied(emptied, asksToKeep))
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
   * mill still exist: a copy without them would be another brew. What else it
   * takes over is up to the switches for repeating and to the fields of its
   * form, as if it had been opened there.
   */
  public async copyBrewToRepeat(_brewToCopy: Brew): Promise<Brew | undefined> {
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

    // The list of all the fields belongs to the form, which the start bundle leaves out.
    const { shownFields } = await import('../stores/brews/brew-field-rules');
    const repeatBrew: Brew = new Brew();
    const preparation = _brewToCopy.getPreparation();
    const settings = this.uiSettingsStorage.getSettings();
    const fields = shownFields(settings, preparation, _brewToCopy.getMill());
    const { values } = draftFrom(_brewToCopy, {
      entry: 'repeat',
      values: repeatBrew,
      preparation,
      settings,
      // Nobody can choose them here.
      always: new Set(['bean_type', 'mill']),
      shows: (field) => fields.includes(field),
      milliseconds: true,
      // Nobody would see a value of another brew before it is saved.
      index: () => prefillIndex([]),
      openBean: () => true,
      openPreparation: () =>
        brewPreparation.finished ? undefined : preparation,
      openMill: () => (brewMill.finished ? undefined : brewMill),
    });
    writeValues(repeatBrew, values);
    writeBeansToSave(repeatBrew);
    const reminders = remindersOf(_brewToCopy);
    if (reminders) {
      repeatBrew.reminders = reminders;
    }

    if (
      _brewToCopy.preparationDeviceBrew &&
      _brewToCopy.preparationDeviceBrew.type &&
      _brewToCopy.preparationDeviceBrew.type !== PreparationDeviceType.NONE
    ) {
      repeatBrew.preparationDeviceBrew = takenMachine(
        this.uiHelper.cloneData(_brewToCopy.preparationDeviceBrew),
      );
    }

    return repeatBrew;
  }

  /** Counts the shown parameters and the devices that have measured the brew. */
  public logUsedBrewParameters(_brew: Brew, _suppliers?: Suppliers) {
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

    // One that has gone since has no name here.
    const scaleDevice: BluetoothScale = this.bleManager.getScale();
    const pressureDevice: PressureDevice = this.bleManager.getPressureDevice();
    if (_suppliers?.weight === 'scale' && scaleDevice) {
      eventsToTrack.push({
        category: BREW_TRACKING.TITLE,
        action: BREW_TRACKING.ACTIONS.PARAMETER_USED + '_' + preparationName,
        name: 'SCALE_DEVICE' + '_' + scaleDevice.device_name,
      });
    }

    if (_suppliers?.pressure === 'pressureSensor' && pressureDevice) {
      eventsToTrack.push({
        category: BREW_TRACKING.TITLE,
        action: BREW_TRACKING.ACTIONS.PARAMETER_USED + '_' + preparationName,
        name: 'PRESSURE_DEVICE' + '_' + pressureDevice.device_name,
      });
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
   * quantities in `kept` (see `emptiedOnSave`).
   */
  public cleanInvisibleBrewData(
    brew: Brew,
    kept: ReadonlySet<MeasuredBrewField> = new Set(),
  ) {
    const parameters = managedBrewParameters(
      brew.getPreparation(),
      this.uiSettingsStorage.getSettings(),
    );
    writeValues(
      brew,
      emptiedOnSave(brew, { parameters, mill: brew.getMill(), measured: kept }),
    );
    writeBeansToSave(brew);
  }

  /**
   * The brew form, edit and detail load when first opened, so the start
   * bundle leaves them out. The app calls this after its first frame, so the
   * first tap on "Brew" does not wait for the form's code.
   */
  public loadBrewForm(): Promise<DialogPage> {
    return newBrewPage();
  }

  public canOpenBrewFormIfNotShowMessage(): boolean {
    if (this.recordings.any()) {
      void this.uiToast.showNoteToast('TOAST_BREW_RECORDING');
      return false;
    }
    if (this.brewFormOpen) {
      void this.uiToast.showNoteToast('TOAST_BREW_ALREADY_OPEN');
      return false;
    }
    return true;
  }

  /**
   * Waits for the answers to what the brew before has asked, but not where a form
   * is open: then nothing opens anyway, which is said at once.
   */
  private async untilAnswered(): Promise<void> {
    if (!this.brewFormOpen) {
      await this.questions.answered();
    }
  }

  /**
   * Whether a brew can begin; asked after the answers, which can archive the last bean. A method
   * that is chosen first has to be there, whatever else its form can do without.
   */
  private async canBeginBrew(choosesMethod = false): Promise<boolean> {
    await this.untilAnswered();
    const lacksMethod = choosesMethod && !this.hasUsablePreparationMethods();
    return !(needsSetup || lacksMethod) || this.canBrewIfNotShowMessage();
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
      const prefill = this.injector.get(BrewPrefillStore);
      const form = await this.screens.load(() => this.loadBrewForm());
      if (!form) {
        return false;
      }
      // Goes through all brews after each change of them: apart from building the form, so that no
      // frame has to wait for both.
      prefill.index();
      await sleep(0);
      const modal = await this.modalController.create({
        component: form,
        id: form.COMPONENT_ID,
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
    return (await this.canBeginBrew()) && (await this.openBrewForm());
  }

  public async addBrewWithPresetBean(_bean) {
    if (await this.canBeginBrew()) {
      await this.openBrewForm({ bean_preset: _bean });
    }
  }

  /** A new brew with `_preparation` chosen, as after the chooser. */
  public async addBrewWithPreparation(_preparation: Preparation) {
    if (await this.canBeginBrew()) {
      await this.openBrewForm({ loadSpecificLastPreparation: _preparation });
    }
  }

  public async addBrewFromVisualizerWithGraph(_brewFlow: BrewFlow) {
    if (await this.canBeginBrew()) {
      await this.openBrewForm({ brew_flow_preset: _brewFlow });
    }
  }
  private findBeanByInternalShareCode(internalBeanShareCode: string) {
    return this.uiBeanStorage
      .getAllEntries()
      .find((b) => b.internal_share_code === internalBeanShareCode);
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
    if (bean && (await this.canBeginBrew(true))) {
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
    await this.untilAnswered();
    await this.openBrewForm({ brew_template: _brew });
  }
  public async longPressAddBrew() {
    if (await this.canBeginBrew(true)) {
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
      await this.openBrewForm({
        loadSpecificLastPreparation: chosen.preparation,
        ...(_presetBean ? { bean_preset: _presetBean } : {}),
      });
    }
  }
  public async editBrew(_brew: Brew): Promise<Brew> {
    const form = await this.screens.load<DialogPage>(storedBrewPage);
    if (!form) {
      return _brew;
    }
    const modal = await this.modalController.create({
      component: form,
      id: form.COMPONENT_ID,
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
   * The brews of a bean, grinder, method or water, or of all bags of one
   * coffee, given by their uuids; those of a grinder may
   * be narrowed to a bean, preparation and burrs, named by `label` on the
   * chip that removes the narrowing.
   */
  public async showAssociatedBrews(
    _uuid: string | readonly string[],
    _type: string,
    narrowed?: { narrowing: BrewNarrowing; label: string },
  ) {
    const [first, ...others] = [_uuid].flat();
    const name = this.entriesOf(_type)().find(
      ({ config }) => config.uuid === first,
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
      htmlAttributes: name
        ? {
            'aria-label': others.length
              ? this.translate.instant(
                  'BEAN_PACK_ALL_BREWS_DIALOG_SCREEN_READER',
                  { beanName: name },
                )
              : this.translate.instant('A11Y.BREWS_OF', { name }),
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
