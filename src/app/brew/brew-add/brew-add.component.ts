import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  forwardRef,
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

import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { sleep } from '../../../classes/devices';
import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { XeniaDevice } from '../../../classes/preparationDevice/xenia/xeniaDevice';
import { Settings } from '../../../classes/settings/settings';
import { BrewBrewingComponent } from '../../../components/brews/brew-brewing/brew-brewing.component';
import { BrewDeviceChipComponent } from '../../../components/brews/brew-device-chip/brew-device-chip.component';
import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { BrewBarComponent } from '../../../components/ui/brew-bar/brew-bar.component';
import BREW_TRACKING from '../../../data/tracking/brewTracking';
import { DisableDoubleClickDirective } from '../../../directive/disable-double-click.directive';
import { BrewBarAction } from '../../../interfaces/brew/brew-bar';
import { VoiceOverMagicTap } from '../../../native/voice-over-magic-tap-plugin';
import { BeanSortFilterHelperService } from '../../../services/beanSortFilterHelper/bean-sort-filter-helper.service';
import { injectDiscardGuard } from '../../../services/discardGuard/discard-guard';
import {
  spokenWeight,
  spokenWeightDecimals,
} from '../../../services/textToSpeech/speech-options';
import { TextToSpeechService } from '../../../services/textToSpeech/text-to-speech.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIHelper } from '../../../services/uiHelper';
import { UIImage } from '../../../services/uiImage';
import { UILog } from '../../../services/uiLog';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { savesInHead } from '../../../stores/brews/brew-bar-rules';
import { SavedBrew } from '../../../stores/brews/brew-follow-ups';
import {
  brewFormChanged,
  BrewFormState,
  brewFormState,
  flowPoints,
} from '../../../stores/brews/brew-form-rules';
import { BrewSaveRunner } from '../../../stores/brews/brew-save-runner';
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
import { BrewFlowComponent } from '../brew-flow/brew-flow.component';
import { injectFooterShown } from '../brew-footer';
import { BrewMaximizeControlsComponent } from '../brew-maximize-controls/brew-maximize-controls.component';
import { AutomaticSave } from './automatic-save';

@Component({
  selector: 'brew-add',
  templateUrl: './brew-add.component.html',
  styleUrls: ['./brew-add.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    BrewDeviceChipComponent,
    // The graph of the form loads the helper that opens this page.
    forwardRef(() => BrewBrewingComponent),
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
  private readonly saveRunner = inject(BrewSaveRunner);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly millStore = inject(MillStore);
  private readonly brewUsage = inject(BrewUsageStore);
  private readonly beanSortFilter = inject(BeanSortFilterHelperService);
  private readonly uiLog = inject(UILog);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiImage = inject(UIImage);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiToast = inject(UIToast);
  private readonly elementRef = inject(ElementRef);
  private readonly textToSpeech = inject(TextToSpeechService);
  private readonly translate = inject(TranslateService);
  private magicTapActive = false;
  private magicTapBusy = false;

  public static readonly COMPONENT_ID: string = 'brew-add';
  @Input() public brew_template: Brew;
  public data: Brew = new Brew();
  public settings: Settings;

  @Input() public brew_flow_preset: BrewFlow;
  @Input() public bean_preset: Bean;

  @Input()
  public loadSpecificLastPreparation: Preparation;

  @ViewChild('brewBrewing', { read: BrewBrewingComponent, static: false })
  public brewBrewing: BrewBrewingComponent;
  // A signal: the form sets its method while it is checked, e.g. for "Brew"
  // at a method, and a plain binding would then be out of date.
  protected readonly brewForm = viewChild('brewBrewing', {
    read: BrewBrewingComponent,
  });
  /** "Save" stands in the head before the brew; once the timer ran, the bar saves. */
  protected readonly headSave = computed(() =>
    savesInHead(this.brewForm()?.barButtons()),
  );

  protected barPressed(_action: BrewBarAction): void {
    if (_action === 'save') {
      void this.finish();
      return;
    }
    this.brewBrewing?.barPressed(_action);
  }

  /** Once for the form, so another try after a failed save writes the same files. */
  private brewUuid: string | undefined;
  /** From the save on, until it failed: the brew is neither saved twice nor given up. */
  private readonly saving = signal(false);

  protected readonly footerShown = injectFooterShown(
    () => this.brewForm()?.barButtons().phase,
  );
  /** The setting; one that is changed while the form is open counts with the next stop. */
  protected readonly savesItself = (): boolean =>
    this.settings.brew_save_automatic_active;
  protected readonly automaticSave = new AutomaticSave({
    delay: () =>
      this.savesItself()
        ? this.settings.brew_save_automatic_active_delay
        : undefined,
    isSaving: this.saving,
    countDown: async (seconds, end) =>
      (await this.uiToast.showAutomaticSaveTimer(seconds, end)) !== 'cancel',
    save: () => {
      // Not awaited: a view that does not close must not hold back the save.
      void this.closeIfOpen(BrewFlowComponent.COMPONENT_ID);
      void this.closeIfOpen(BrewMaximizeControlsComponent.COMPONENT_ID);
      void this.finish(true);
    },
    putOff: () => this.brewBrewing?.staysInForm(),
  });
  private formStart: BrewFormState | undefined;
  private enteredWhileLoading = false;
  private readonly discardGuard = injectDiscardGuard({
    question: 'PAGE_BREW_DISCARD_CONFIRM',
    changed: () => this.formChanged(),
    close: () => this.dismiss(),
    discarded: () => this.uiImage.deleteAddedPhotos(this.data),
    saving: this.saving,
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

  constructor() {
    effect((onCleanup) => {
      const session = this.brewForm()?.session();
      if (session) {
        const hears = this.automaticSave.follow(session);
        onCleanup(() => hears.unsubscribe());
      }
    });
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

      this.doMagicTap();
    } finally {
      this.magicTapBusy = false;
    }
  }

  private doMagicTap(): void {
    const form = this.brewBrewing;
    const { clock, progress, state } = form.session();
    if (state().phase === 'starting') {
      return;
    }
    const { running, started } = clock.status();
    const action = magicTapAction({
      awaitsShot: progress.awaitsShot(),
      running,
      started: started || form.isOver(),
      flowPoints: flowPoints(form.brewBrewingGraphEl?.flow_profile_raw),
    });
    switch (action) {
      case 'stopWaiting':
        form.barPressed(action);
        break;
      case 'stop':
        // The end of the brew is said with it, so this follows that.
        form.press('finish');
        this.speakMagicTapStop(clock.seconds());
        break;
      case 'resetFirst':
        this.speakResetFirst(clock.seconds());
        break;
      case 'start':
        // As the main button of the bar does; a wait for the machine says itself what to do there.
        form.pressStart(() =>
          this.textToSpeech.speakInFull(
            this.translate.instant('TEXT_TO_SPEECH.MAGIC_TAP_TIMER_STARTED'),
          ),
        );
        break;
    }
  }

  private speakResetFirst(seconds: number): void {
    const time = spokenStopTime(seconds);
    this.textToSpeech.speakInFull(
      this.translate.instant('TEXT_TO_SPEECH.MAGIC_TAP_RESET_FIRST', { time }),
    );
  }

  private speakMagicTapStop(seconds: number): void {
    const time = spokenStopTime(seconds);
    const graph = this.brewBrewing.brewBrewingGraphEl;
    const { counted } = this.brewBrewing.session().readings.latest();
    const grams = graph?.weighedByScale() ? counted : undefined;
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
    this.automaticSave.stop();
    this.stopScaleTimer();
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      BrewAddComponent.COMPONENT_ID,
    );
  }

  private async closeIfOpen(id: string): Promise<void> {
    try {
      await this.modalController.dismiss(undefined, undefined, id);
    } catch {
      // Ionic rejects when no such view is open.
    }
  }

  private stopScaleTimer() {
    this.brewBrewing?.brewBrewingGraphEl?.stopScaleTimer();
  }

  public finish(_automaticSave = false): Promise<void> {
    return this.saveRunner.saveForm({
      way: _automaticSave ? 'automatic' : 'byHand',
      saving: this.saving,
      store: () => this.storeBrew(),
      close: () => void this.dismiss(),
    });
  }

  private async storeBrew(): Promise<SavedBrew | undefined> {
    this.automaticSave.stop();
    await this.uiAlert.showLoadingMessage(undefined, undefined, true);
    await sleep(50);
    await this.manageBrewBrewingTimer();
    this.brewBrewing?.takeRunningClocks();
    this.uiBrewHelper.cleanInvisibleBrewData(
      this.data,
      new Set(this.brewBrewing?.measured.keys()),
    );
    this.brewUuid ??= crypto.randomUUID();
    const graph = this.brewBrewing.brewBrewingGraphEl;
    return this.saveRunner.add({
      brew: this.data,
      uuid: this.brewUuid,
      unixTimestamp: this.getCustomBrewTime(),
      flow: graph?.flow_profile_raw,
      machineNotes: graph?.machineNotes,
      reference: this.brew_flow_preset && graph?.reference_profile_raw,
      readMachineLog: this.machineLogReader(),
      suppliers: graph?.sources(),
    });
  }

  /** Reads the log of a connected Xenia, where the user wants it in the note. */
  private machineLogReader(): (() => Promise<unknown>) | undefined {
    const section = this.brewBrewing.brewBrewingPreparationDeviceEl;
    if (
      section?.getDataPreparationDeviceType() !== PreparationDeviceType.XENIA
    ) {
      return undefined;
    }
    const xenia = section.preparationDevice as XeniaDevice | undefined;
    return xenia?.getSaveLogfilesFromMachine()
      ? () => xenia.getLogs()
      : undefined;
  }

  /** Undefined stores the brew with the time it is saved. */
  private getCustomBrewTime(): number | undefined {
    const checkData = this.getSettingsOrPreparation();
    return savedBrewUnix({
      fieldShown: checkData.manage_parameters.set_custom_brew_time === true,
      imported: !!this.brewBrewing.shotImport(),
      custom: this.brewBrewing.customCreationDate,
      startedAt: this.brewBrewing.startedAt(),
    });
  }

  private getSettingsOrPreparation(): Settings | Preparation {
    if (this.getPreparation().use_custom_parameters === true) {
      return this.getPreparation();
    } else {
      return this.settings;
    }
  }

  private async manageBrewBrewingTimer() {
    if (this.brewBrewing?.endForSaving()) {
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

  public ngOnDestroy() {
    this.automaticSave.stop();
    this.setMagicTapEnabled(false);
  }
}
