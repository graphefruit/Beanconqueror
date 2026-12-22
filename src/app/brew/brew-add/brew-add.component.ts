import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  Input,
  OnDestroy,
  signal,
  viewChild,
  ViewChild,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonFooter,
  IonHeader,
  ModalController,
} from '@ionic/angular';

import { Capacitor } from '@capacitor/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import moment from 'moment';
import { Subscription } from 'rxjs';

import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { ReferenceGraph } from '../../../classes/brew/referenceGraph';
import {
  BluetoothScale,
  SCALE_TIMER_COMMAND,
  sleep,
} from '../../../classes/devices';
import { Mill } from '../../../classes/mill/mill';
import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { XeniaDevice } from '../../../classes/preparationDevice/xenia/xeniaDevice';
import { Settings } from '../../../classes/settings/settings';
import { storedOrReported } from '../../../classes/storedOrReported';
import { BrewBrewingComponent } from '../../../components/brews/brew-brewing/brew-brewing.component';
import { BrewDeviceChipComponent } from '../../../components/brews/brew-device-chip/brew-device-chip.component';
import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import {
  BrewBarAction,
  BrewBarComponent,
} from '../../../components/ui/brew-bar/brew-bar.component';
import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import BREW_TRACKING from '../../../data/tracking/brewTracking';
import { DisableDoubleClickDirective } from '../../../directive/disable-double-click.directive';
import { AppEventType } from '../../../enums/appEvent/appEvent';
import { REFERENCE_GRAPH_TYPE } from '../../../enums/brews/referenceGraphType';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes'; // Added import
import { VoiceOverMagicTap } from '../../../native/voice-over-magic-tap-plugin';
import { BeanSortFilterHelperService } from '../../../services/beanSortFilterHelper/bean-sort-filter-helper.service';
import { BrewTrackingService } from '../../../services/brewTracking/brew-tracking.service';
import { CoffeeBluetoothDevicesService } from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { injectDiscardGuard } from '../../../services/discardGuard/discard-guard';
import { EventQueueService } from '../../../services/queueService/queue-service.service';
import {
  spokenWeight,
  spokenWeightDecimals,
} from '../../../services/textToSpeech/speech-options';
import { TextToSpeechService } from '../../../services/textToSpeech/text-to-speech.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIHealthKit } from '../../../services/uiHealthKit';
import { UIHelper } from '../../../services/uiHelper';
import { UIImage } from '../../../services/uiImage';
import { UILog } from '../../../services/uiLog';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { VisualizerService } from '../../../services/visualizerService/visualizer-service.service';
import { BeanCommands } from '../../../stores/beans/bean-commands';
import { BrewCommands } from '../../../stores/brews/brew-commands';
import {
  brewFormChanged,
  BrewFormState,
  brewFormState,
  flowPoints,
} from '../../../stores/brews/brew-form-rules';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import {
  magicTapAction,
  spokenStopTime,
} from '../../../stores/brews/magic-tap-rules';
import { savedBrewUnix } from '../../../stores/brews/shot-import-rules';
import { millLists } from '../../../stores/mills/mill-rules';
import { MillStore } from '../../../stores/mills/mill.store';
import { firstOfList } from '../../../stores/preparations/preparation-list-rules';
import { SettingsPopoverBluetoothActionsComponent } from '../../settings/settings-popover-bluetooth-actions/settings-popover-bluetooth-actions.component';

// Define this interface if not already globally available or imported
interface IEventPayload {
  category: string;
  action: string;
  name?: string;
  value?: number;
}

@Component({
  selector: 'brew-add',
  templateUrl: './brew-add.component.html',
  styleUrls: ['./brew-add.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    BrewDeviceChipComponent,
    BrewBrewingComponent,
    DisableDoubleClickDirective,
    TranslatePipe,
    IonHeader,
    IonButton,
    IonContent,
    IonFooter,
    HeaderComponent,
    HeaderDismissButtonComponent,
    HeaderButtonComponent,
    BrewBarComponent,
  ],
})
export class BrewAddComponent implements OnDestroy {
  private readonly modalController = inject(ModalController);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly uiPreparationStorage = inject(UIPreparationStorage);
  private readonly brewCommands = inject(BrewCommands);
  private readonly beanCommands = inject(BeanCommands);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly millStore = inject(MillStore);
  private readonly brewUsage = inject(BrewUsageStore);
  private readonly beanSortFilter = inject(BeanSortFilterHelperService);
  private readonly uiToast = inject(UIToast);
  private readonly uiLog = inject(UILog);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly uiHealthKit = inject(UIHealthKit);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiImage = inject(UIImage);
  private readonly brewTracking = inject(BrewTrackingService);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly bleManager = inject(CoffeeBluetoothDevicesService);
  private readonly visualizerService = inject(VisualizerService);
  private readonly uiHelper = inject(UIHelper);
  private readonly eventQueue = inject(EventQueueService);
  private readonly elementRef = inject(ElementRef);
  private readonly textToSpeech = inject(TextToSpeechService);
  private readonly translate = inject(TranslateService);
  private magicTapActive = false;
  private magicTapBusy = false;

  public static readonly COMPONENT_ID: string = 'brew-add';
  @Input('brew_template') public brew_template: Brew;
  public data: Brew = new Brew();
  public settings: Settings;

  @Input() public brew_flow_preset: BrewFlow;
  @Input() public bean_preset: Bean;

  @Input('loadSpecificLastPreparation')
  public loadSpecificLastPreparation: Preparation;

  @ViewChild('brewBrewing', { read: BrewBrewingComponent, static: false })
  public brewBrewing: BrewBrewingComponent;
  // A signal: the form sets its method while it is checked, e.g. for "Brew"
  // at a method, and a plain binding would then be out of date.
  protected readonly brewForm = viewChild('brewBrewing', {
    read: BrewBrewingComponent,
  });
  /** "Save" stands in the head before the brew; once the timer ran, the bar saves. */
  protected readonly headSave = computed(() => {
    const phase = this.brewForm()?.barButtons().phase ?? 'before';
    return phase === 'before' || phase === 'waiting';
  });

  protected barPressed(_action: BrewBarAction): void {
    if (_action === 'save') {
      void this.finish();
      return;
    }
    this.brewBrewing?.barPressed(_action);
  }

  @Input() private hide_toast_message: boolean;
  private brewUuid: string | undefined;
  /** A graph of the brew could not be written; said once the brew is saved. */
  private graphLost = false;

  /** The keyboard covers the footer, so it goes while the keyboard is shown. */
  public readonly showFooter = signal(true);
  private formStart: BrewFormState | undefined;
  private enteredWhileLoading = false;
  private readonly discardGuard = injectDiscardGuard({
    question: 'PAGE_BREW_DISCARD_CONFIRM',
    changed: () => this.formChanged(),
    close: () => this.dismiss(),
    discarded: () => this.uiImage.deleteAddedPhotos(this.data),
  });
  /**
   * The form is built a frame after the modal, so choosing the beans and
   * the method above and building the fields do not fall into one frame.
   */
  protected readonly formShown = signal(false);
  /**
   * The bar follows a frame after the form: measuring whether its line fits
   * would otherwise lay out the whole new form within the form's frame.
   */
  protected readonly barShown = signal(false);
  public automaticSaveSubscription: Subscription = undefined;
  public closeBrewScreenSubscription: Subscription = undefined;

  constructor() {
    // Initialize to standard in drop down
    this.settings = this.uiSettingsStorage.getSettings();

    // The first current entry of each list in its order; the brew form takes
    // those of the last brew instead where the settings say so.
    this.data.bean = this.firstBean();
    this.data.method_of_preparation = firstOfList(
      this.uiPreparationStorage.getAllEntries(),
      this.brewUsage.byPreparation(),
      this.settings.preparation_sort?.OPEN,
    )?.config.uuid;
    this.data.mill = millLists(this.millStore.entries()).open[0]?.config.uuid;

    // A task after the frame: a timeout alone may run before it is painted.
    let frame: number;
    let task: ReturnType<typeof setTimeout>;
    const afterFrame = (_then: () => void) => {
      frame = requestAnimationFrame(() => {
        task = setTimeout(_then);
      });
    };
    afterFrame(() => {
      this.formShown.set(true);
      afterFrame(() => this.barShown.set(true));
    });
    inject(DestroyRef).onDestroy(() => {
      cancelAnimationFrame(frame);
      clearTimeout(task);
    });
    const eventSubs = this.eventQueue.on(AppEventType.BREW_AUTOMATIC_SAVE);
    this.automaticSaveSubscription = eventSubs.subscribe((event) => {
      this.finish(true);
    });

    const eventCloseScreen = this.eventQueue.on(AppEventType.CLOSE_BREW_SCREEN);
    this.closeBrewScreenSubscription = eventCloseScreen.subscribe((event) => {
      this.dismiss();
    });
  }
  @HostListener('window:keyboardWillShow')
  public hideFooter() {
    this.showFooter.set(false);
  }
  @HostListener('window:keyboardWillHide')
  public showFooterAgain() {
    this.showFooter.set(true);
  }

  public ionViewDidEnter(): void {
    this.setMagicTapEnabled(true);
    this.uiAnalytics.trackEvent(BREW_TRACKING.TITLE, BREW_TRACKING.ACTIONS.ADD);
    if (this.settings.wake_lock) {
      this.uiHelper.deviceKeepAwake();
    }

    /**
     * We don'T need to await here, because the coordinates are set in the background
     */
    this.setCoordinates(true);
  }

  public brewLoaded(): void {
    this.formStart = this.formState();
  }

  // Typing and choosing fire these events, values set by the form do not.
  @HostListener('input')
  @HostListener('ionChange')
  public noteInput(): void {
    if (this.formStart === undefined) {
      this.enteredWhileLoading = true;
    }
  }

  private formState(): BrewFormState {
    return brewFormState(
      this.data,
      this.brewBrewing?.brewBrewingGraphEl?.flow_profile_raw,
    );
  }

  private formChanged(): boolean {
    return brewFormChanged(this.formStart, this.formState(), {
      timerRunning: this.brewBrewing?.timer?.isTimerRunning() === true,
      enteredWhileLoading: this.enteredWhileLoading,
    });
  }

  public confirmDismiss(): Promise<void> {
    return this.discardGuard.confirmDismiss();
  }

  public ionViewWillLeave() {
    this.setMagicTapEnabled(false);
    if (this.settings.wake_lock) {
      this.uiHelper.deviceAllowSleepAgain();
    }
  }

  private setMagicTapEnabled(enabled: boolean): void {
    this.magicTapActive = enabled;
    if (Capacitor.getPlatform() === 'ios') {
      void VoiceOverMagicTap.setEnabled({ enabled }).catch((error) => {
        console.error('Could not update VoiceOver Magic Tap', error);
      });
    }
  }

  @HostListener('window:voiceOverMagicTap')
  public async handleVoiceOverMagicTap(): Promise<void> {
    if (!this.magicTapActive || this.magicTapBusy || !this.brewBrewing?.timer) {
      return;
    }
    this.magicTapBusy = true;
    try {
      const topModal = await this.modalController.getTop();
      const blockingOverlay = Array.from(
        document.querySelectorAll(
          'ion-alert, ion-action-sheet, ion-popover, ion-loading, ion-picker',
        ),
      ).some((overlay) => !overlay.classList.contains('overlay-hidden'));
      if (
        !this.magicTapActive ||
        topModal?.querySelector('brew-add') !== this.elementRef.nativeElement ||
        blockingOverlay
      ) {
        return;
      }

      const timer = this.brewBrewing.timer;
      const action = magicTapAction({
        running: timer.isTimerRunning(),
        seconds: timer.getSeconds(),
        milliseconds: timer.getMilliseconds(),
        flowPoints: flowPoints(
          this.brewBrewing.brewBrewingGraphEl?.flow_profile_raw,
        ),
      });
      if (action === 'stop') {
        // Pausing says the brew end first, so this follows it.
        timer.pauseTimer('click');
        this.speakMagicTapStop(timer.getSeconds());
        return;
      }
      if (action === 'resetAndStart') {
        timer.resetWithoutEmit();
        await this.brewBrewing.timerReset(undefined);
      }
      if (this.magicTapActive && !timer.isTimerRunning()) {
        await this.brewBrewing.timerStartPressed(undefined);
        if (timer.isTimerRunning()) {
          this.textToSpeech.speakInFull(
            this.translate.instant(
              action === 'start'
                ? 'TEXT_TO_SPEECH.MAGIC_TAP_TIMER_STARTED'
                : 'TEXT_TO_SPEECH.MAGIC_TAP_RESET_AND_STARTED',
            ),
          );
        }
      }
    } finally {
      this.magicTapBusy = false;
    }
  }

  private speakMagicTapStop(seconds: number): void {
    const time = spokenStopTime(seconds);
    let grams: number | undefined;
    try {
      grams = this.bleManager.getScale()?.getWeight();
    } catch {
      // The scale went away: the time alone is said.
    }
    this.textToSpeech.speakInFull(
      grams === undefined
        ? this.translate.instant('TEXT_TO_SPEECH.MAGIC_TAP_STOPPED', { time })
        : this.translate.instant(
            'TEXT_TO_SPEECH.MAGIC_TAP_STOPPED_WITH_WEIGHT',
            {
              time,
              weight: spokenWeight(
                grams,
                spokenWeightDecimals(this.settings.text_to_speech_whole_grams),
                this.settings.language,
              ),
            },
          ),
    );
  }

  private async setCoordinates(_highAccuracy: boolean): Promise<void> {
    if (!this.settings.track_brew_coordinates) {
      return;
    }
    try {
      // Loaded only here: on import the plugin watches every change of the page.
      const { Geolocation } = await import('@capacitor/geolocation');
      const resp = await Geolocation.getCurrentPosition({
        maximumAge: 3000,
        timeout: 5000,
        enableHighAccuracy: _highAccuracy,
      });
      this.data.coordinates.latitude = resp.coords.latitude;
      this.data.coordinates.accuracy = resp.coords.accuracy;
      this.data.coordinates.altitude = resp.coords.altitude;
      this.data.coordinates.altitudeAccuracy = resp.coords.altitudeAccuracy;
      this.data.coordinates.heading = resp.coords.heading;
      this.data.coordinates.speed = resp.coords.speed;
      this.data.coordinates.longitude = resp.coords.longitude;
      // Without the values: the user can export the log and send it on.
      this.uiLog.info('BREW - Coordinates found');
    } catch (error) {
      this.uiLog.error('BREW - No Coordinates found', error);
      if (_highAccuracy === true) {
        this.uiLog.error('BREW - Try to get coordinates with low accuracy');
        return await this.setCoordinates(false);
      }
    }
  }

  public async popoverActionsBrew() {
    const popover = await this.modalController.create({
      component: SettingsPopoverBluetoothActionsComponent,
      componentProps: {},
      id: SettingsPopoverBluetoothActionsComponent.COMPONENT_ID,
      cssClass: 'popover-actions',
      breakpoints: [0, 0.5],
      // One sheet size only: the drag handle cannot change anything, so it stays
      // out of the tab order (Ionic 9 makes it a keyboard stop by default).
      handleBehavior: 'none',
      initialBreakpoint: 0.5,
    });
    await popover.present();
    await popover.onWillDismiss();
  }

  public async dismiss() {
    this.stopScaleTimer();
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      BrewAddComponent.COMPONENT_ID,
    );
  }

  private stopScaleTimer() {
    const scale: BluetoothScale = this.bleManager.getScale();
    if (scale) {
      scale.setTimer(SCALE_TIMER_COMMAND.STOP);
    }
  }

  public async finish(_automaticSave: boolean = false) {
    this.deattachBrewAutoSave();
    let added: Brew | undefined;
    try {
      await this.uiAlert.showLoadingMessage(undefined, undefined, true);
      await sleep(50);
      added = await this.storeBrew();
    } catch (error) {
      this.uiLog.error('Brew add - The brew could not be saved', error);
      // Before the message, which would wait behind the spinner.
      await this.uiAlert.hideLoadingSpinner();
      await this.uiAlert.showMessageWithDetails('BREW_NOT_SAVED', error);
    }
    if (!added) {
      // The form stays open with what was entered.
      return;
    }
    await this.followUp(added, _automaticSave);

    await this.uiAlert.hideLoadingSpinner();
    await sleep(100);

    this.dismiss();
  }

  /** What follows the stored brew, each step whether or not another failed. */
  private async followUp(added: Brew, _automaticSave: boolean): Promise<void> {
    await this.afterSaving(
      'telling the machine',
      () => void this.uiPreparationHelper.doMachineSpecificSyncs(added),
    );
    await this.afterSaving('uploading to Visualizer', () =>
      this.manageUploadToVisualizer(added),
    );
    await this.afterSaving('tracking the caffeine', () =>
      this.manageCaffeineConsumption(),
    );
    await this.afterSaving('setting the opening date', () =>
      this.manageOpenDateForBean(),
    );
    if (!this.hide_toast_message) {
      this.uiToast.showInfoToast('TOAST_BREW_ADDED_SUCCESSFULLY');
    }
    await this.afterSaving('tracking the brew', () =>
      this.brewTracking.trackBrew(added),
    );
    await this.uiAlert.hideLoadingSpinner();
    await sleep(100);

    if (this.graphLost) {
      await this.uiAlert.showMessage(
        'BREW_GRAPH_NOT_SAVED',
        'CARE',
        undefined,
        true,
      );
    }
    if (_automaticSave === false) {
      await this.afterSaving('asking about empty packages', () =>
        this.askAboutEmptyPackages(),
      );
    }
    await this.afterSaving('the statistics of the fields', () =>
      this.uiBrewHelper.logUsedBrewParameters(this.data),
    );
    await this.afterSaving('the statistics of the brew', () =>
      this.trackAddedBrew(added),
    );
    await this.afterSaving('keeping the log of the machine', () =>
      this.keepXeniaLog(added),
    );
  }

  /**
   * A step after the brew was stored. One that fails is only logged: the brew
   * is saved, and the form closes.
   */
  private async afterSaving(_step: string, _run: () => unknown): Promise<void> {
    try {
      await _run();
    } catch (error) {
      this.uiLog.error(`Brew add - Saved, but ${_step} failed`, error);
    }
  }

  /**
   * Stores the brew of the form. Resolves undefined when it could not be
   * stored, which has been reported then.
   */
  private async storeBrew(): Promise<Brew | undefined> {
    this.uiLog.log('Brew add - Step 1');
    await this.manageBrewBrewingTimer();

    this.uiLog.log('Brew add - Step 2');
    this.uiBrewHelper.cleanInvisibleBrewData(
      this.data,
      this.brewBrewing?.measured,
    );

    // The brew is complete before it is stored, so the brew collection is
    // written once. Its flow profile files are named after it, so the uuid
    // is fixed beforehand: once for the form, so another try after a failed
    // save writes the same files again instead of leaving them behind.
    this.brewUuid ??= crypto.randomUUID();
    const uuid = this.brewUuid;
    this.uiLog.log('Brew add - Step 3');
    await this.manageFlowProfile(uuid);

    this.uiLog.log('Brew add - Step 4');
    let addedBrewObj: Brew;
    const stored = await storedOrReported(this.uiAlert, async () => {
      const added = await this.brewCommands.add(this.data, {
        uuid,
        unix_timestamp: this.getCustomBrewTime(),
      });
      addedBrewObj = added.entry;
      if (!added.saved) {
        // Before the message, which would wait behind the spinner.
        await this.uiAlert.hideLoadingSpinner();
      }
      return added.saved;
    });
    return stored ? addedBrewObj : undefined;
  }

  /** Each bean of the brew can have emptied its package. */
  private async askAboutEmptyPackages(): Promise<void> {
    for (const bean of this.data.getBeans()) {
      if (this.uiBrewHelper.checkIfBeanPackageIsConsumed(bean)) {
        await this.uiBrewHelper.checkIfBeanPackageIsConsumedTriggerMessageAndArchive(
          bean,
        );
      }
    }
  }

  private trackAddedBrew(addedBrewObj: Brew): void {
    const eventsToTrack: IEventPayload[] = [];
    // Add subsequent events to the same eventsToTrack array
    eventsToTrack.push({
      category: BREW_TRACKING.TITLE,
      action: BREW_TRACKING.ACTIONS.ADD_FINISH,
    });
    eventsToTrack.push({
      category: BREW_TRACKING.TITLE,
      action: BREW_TRACKING.ACTIONS.ADD_FINISH_PREPARATION_TYPE,
      name: addedBrewObj.getPreparation().type,
    });
    eventsToTrack.push({
      category: BREW_TRACKING.TITLE,
      action: BREW_TRACKING.ACTIONS.ADD_FINISH_PREPARATION_STYLE,
      name: addedBrewObj.getPreparation().style_type,
    });

    const bean: Bean = this.data.getBean();
    if (bean.roaster) {
      eventsToTrack.push({
        category: BEAN_TRACKING.TITLE,
        action:
          BEAN_TRACKING.ACTIONS.BREW_TRACKED.TITLE +
          '_' +
          bean.roaster +
          '_' +
          bean.name,
        name:
          BEAN_TRACKING.ACTIONS.BREW_TRACKED.PARAMETER.PREPARATION_NAME +
          '_' +
          addedBrewObj.getPreparation().name,
      });
      eventsToTrack.push({
        category: BEAN_TRACKING.TITLE,
        action:
          BEAN_TRACKING.ACTIONS.BREW_TRACKED.TITLE +
          '_' +
          bean.roaster +
          '_' +
          bean.name,
        name:
          BEAN_TRACKING.ACTIONS.BREW_TRACKED.PARAMETER.PREPARATION_TYPE +
          '_' +
          addedBrewObj.getPreparation().type,
      });
      eventsToTrack.push({
        category: BEAN_TRACKING.TITLE,
        action:
          BEAN_TRACKING.ACTIONS.BREW_TRACKED.TITLE +
          '_' +
          bean.roaster +
          '_' +
          bean.name,
        name:
          BEAN_TRACKING.ACTIONS.BREW_TRACKED.PARAMETER.PREPARATION_STYLE +
          '_' +
          addedBrewObj.getPreparation().style_type,
      });

      const water = this.data.getWater();
      if (water && water.name) {
        eventsToTrack.push({
          category: BEAN_TRACKING.TITLE,
          action:
            BEAN_TRACKING.ACTIONS.BREW_TRACKED.TITLE +
            '_' +
            bean.roaster +
            '_' +
            bean.name,
          name:
            BEAN_TRACKING.ACTIONS.BREW_TRACKED.PARAMETER.WATER_NAME +
            '_' +
            water.name,
        });
      }

      const grinder: Mill = this.data.getMill();
      if (grinder && grinder.name) {
        eventsToTrack.push({
          category: BEAN_TRACKING.TITLE,
          action:
            BEAN_TRACKING.ACTIONS.BREW_TRACKED.TITLE +
            '_' +
            bean.roaster +
            '_' +
            bean.name,
          name:
            BEAN_TRACKING.ACTIONS.BREW_TRACKED.PARAMETER.GRINDER_NAME +
            '_' +
            grinder.name,
        });
      }
    }

    // Single call to trackBulkEvents after all events are collected
    if (eventsToTrack.length > 0) {
      this.uiAnalytics.trackBulkEvents(eventsToTrack);
    }
  }

  /** The log of a Xenia goes into the note of the brew, with a second save. */
  private async keepXeniaLog(addedBrewObj: Brew): Promise<void> {
    if (
      this.brewBrewing?.brewBrewingPreparationDeviceEl?.getDataPreparationDeviceType() ===
      PreparationDeviceType.XENIA
    ) {
      const prepDeviceCall: XeniaDevice = this.brewBrewing
        .brewBrewingPreparationDeviceEl.preparationDevice as XeniaDevice;
      if (prepDeviceCall.getSaveLogfilesFromMachine()) {
        try {
          const logs = await prepDeviceCall.getLogs();
          addedBrewObj.note = addedBrewObj.note + '\r\n' + JSON.stringify(logs);
          await this.brewCommands.update(addedBrewObj);
        } catch (ex) {
          this.uiLog.log('We could not get the logs from xenia', ex);
          this.uiToast.showInfoToast(
            'PREPARATION_DEVICE.TYPE_XENIA.LOGS_COULD_NOT_BE_LOADED',
          );
        }
      }
    }
  }

  private manageCaffeineConsumption(): void {
    this.uiLog.log('Brew add - Step 7');
    if (
      this.settings.track_caffeine_consumption &&
      this.data.getCaffeinatedAmount() > 0
    ) {
      this.uiHealthKit.trackCaffeineConsumption(
        this.data.getCaffeinatedAmount(),
        moment(this.brewBrewing.customCreationDate).toDate(),
      );
    }
  }

  private async manageOpenDateForBean() {
    //#825
    this.uiLog.log('Brew add - Step OpenDateForBean');
    for (const bean of this.data.getBeans()) {
      if (bean && !bean.openDate) {
        if (this.settings.bean_manage_parameters.openDate === true) {
          await this.beanCommands.setOpenDate(
            bean.config.uuid,
            this.brewBrewing.customCreationDate ||
              moment(new Date()).toISOString(),
          );
        }
      }
    }
  }

  private manageUploadToVisualizer(addedBrewObj: Brew): void {
    if (
      this.settings.visualizer_active &&
      this.settings.visualizer_upload_automatic
    ) {
      if (addedBrewObj.flow_profile) {
        this.uiLog.log('Upload shot to visualizer');
        this.visualizerService.uploadToVisualizer(addedBrewObj);
      } else {
        this.uiLog.log('No flow profile given, dont upload');
      }
    } else {
      this.uiLog.log('Visualizer not active or upload automatic not activated');
    }
  }

  /**
   * Undefined stores the brew with the time it is saved. An imported shot
   * keeps its own time, also when the field "Time of the brew" is off.
   */
  private getCustomBrewTime(): number | undefined {
    const checkData = this.getSettingsOrPreparation();
    const unix = savedBrewUnix({
      fieldShown: checkData.manage_parameters.set_custom_brew_time === true,
      imported: !!this.brewBrewing.shotImport(),
      custom: this.brewBrewing.customCreationDate,
    });
    if (unix !== undefined) {
      this.uiLog.log('Brew add - Step 6');
    }
    return unix;
  }

  private getSettingsOrPreparation(): Settings | Preparation {
    if (this.getPreparation().use_custom_parameters === true) {
      return this.getPreparation();
    } else {
      return this.settings;
    }
  }

  /**
   * Writes the flow profile files of the brew to be stored under `_uuid` and
   * sets their paths on it. A failure here never keeps the brew from being
   * stored; the user is told once it is.
   */
  private async manageFlowProfile(_uuid: string) {
    this.graphLost = false;
    // A try before that failed can have set it for a graph reset since.
    this.data.flow_profile = '';
    try {
      if (this.hasAnyFlowProfileRequisites()) {
        this.uiLog.log('Brew add - Step 5');
        this.data.flow_profile = await this.brewBrewing.saveFlowProfile(_uuid);

        /**
         * if this is true, it means we have a brew flow preset, aswell as having a loaded reference profile, but the choosen reference profile is empty, that means it wasn't stored anywhere **/
        if (
          this.brew_flow_preset &&
          (this.brewBrewing.brewBrewingGraphEl.reference_profile_raw?.weight
            ?.length > 0 ||
            this.brewBrewing.brewBrewingGraphEl.reference_profile_raw
              ?.pressureFlow?.length > 0 ||
            this.brewBrewing.brewBrewingGraphEl.reference_profile_raw
              ?.temperatureFlow?.length > 0) &&
          this.data.reference_flow_profile.type === REFERENCE_GRAPH_TYPE.NONE
        ) {
          await this.brewBrewing.saveReferenceFlowProfile(_uuid);

          this.data.reference_flow_profile = new ReferenceGraph();
          this.data.reference_flow_profile.type =
            REFERENCE_GRAPH_TYPE.IMPORTED_GRAPH;
          this.data.reference_flow_profile.uuid = _uuid;
        }
      }
    } catch (ex) {
      this.uiLog.error('Brew add - Flow profile could not be saved', ex);
      this.graphLost = true;
    }
  }

  private hasAnyFlowProfileRequisites() {
    return (
      this.brewBrewing.brewBrewingGraphEl?.flow_profile_raw.weight.length > 0 ||
      this.brewBrewing.brewBrewingGraphEl?.flow_profile_raw.pressureFlow
        .length > 0 ||
      this.brewBrewing.brewBrewingGraphEl?.flow_profile_raw.temperatureFlow
        .length > 0
    );
  }

  private async manageBrewBrewingTimer() {
    if (this.brewBrewing?.timer?.isTimerRunning()) {
      this.brewBrewing.timer.pauseTimer('click');

      //Don't ask we why we sleep here, but looks like we need it
      await sleep(100);
    }
  }

  /**
   * The first bean of the list of open beans in its sort, without its
   * filters; with only frozen beans the first of those by name.
   */
  private firstBean(): string | undefined {
    const beans = this.uiBeanStorage
      .getAllEntries()
      .filter((bean) => !bean.finished)
      .sort((a, b) => a.name.localeCompare(b.name));
    const open = this.beanSortFilter.initializeBeansView(
      'open',
      beans,
      '',
      this.settings.bean_sort.OPEN,
      this.settings.GET_BEAN_FILTER(),
    );
    return (open[0] ?? beans[0])?.config.uuid;
  }

  public getPreparation(): Preparation {
    return this.uiPreparationStorage.getByUUID(this.data.method_of_preparation);
  }

  public deattachBrewAutoSave() {
    if (this.automaticSaveSubscription) {
      this.automaticSaveSubscription.unsubscribe();
      this.automaticSaveSubscription = undefined;
    }
  }

  public ngOnDestroy() {
    this.setMagicTapEnabled(false);
    if (this.closeBrewScreenSubscription) {
      this.closeBrewScreenSubscription.unsubscribe();
      this.closeBrewScreenSubscription = undefined;
    }
    if (this.automaticSaveSubscription) {
      this.automaticSaveSubscription.unsubscribe();
      this.automaticSaveSubscription = undefined;
    }

    this.deattachBrewAutoSave();
  }
}
