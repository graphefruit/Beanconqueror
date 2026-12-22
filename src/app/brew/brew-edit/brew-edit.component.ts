import {
  ChangeDetectionStrategy,
  Component,
  computed,
  HostListener,
  inject,
  Input,
  OnInit,
  signal,
  ViewChild,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonFooter,
  IonHeader,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';
import moment from 'moment';

import { Brew } from '../../../classes/brew/brew';
import {
  BluetoothScale,
  SCALE_TIMER_COMMAND,
  sleep,
} from '../../../classes/devices';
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
import BREW_TRACKING from '../../../data/tracking/brewTracking';
import { IBrew } from '../../../interfaces/brew/iBrew';
import { BrewTrackingService } from '../../../services/brewTracking/brew-tracking.service';
import { CoffeeBluetoothDevicesService } from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { injectDiscardGuard } from '../../../services/discardGuard/discard-guard';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIHelper } from '../../../services/uiHelper';
import { UIImage } from '../../../services/uiImage';
import { UILog } from '../../../services/uiLog';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { VisualizerService } from '../../../services/visualizerService/visualizer-service.service';
import {
  reconcileFormBeans,
  writeBeansToSave,
} from '../../../stores/brews/brew-bean-form-rules';
import { BrewCommands } from '../../../stores/brews/brew-commands';
import {
  brewFormChanged,
  BrewFormState,
  brewFormState,
  flowPoints,
} from '../../../stores/brews/brew-form-rules';
import { SettingsPopoverBluetoothActionsComponent } from '../../settings/settings-popover-bluetooth-actions/settings-popover-bluetooth-actions.component';

declare var window;

@Component({
  selector: 'brew-edit',
  templateUrl: './brew-edit.component.html',
  styleUrls: ['./brew-edit.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    BrewDeviceChipComponent,
    BrewBrewingComponent,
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
export class BrewEditComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly brewCommands = inject(BrewCommands);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiToast = inject(UIToast);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly brewTracking = inject(BrewTrackingService);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly bleManager = inject(CoffeeBluetoothDevicesService);
  private readonly uiAlert = inject(UIAlert);
  private readonly visualizerService = inject(VisualizerService);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiImage = inject(UIImage);
  private readonly uiLog = inject(UILog);

  public static readonly COMPONENT_ID: string = 'brew-edit';
  @ViewChild('brewBrewing', { read: BrewBrewingComponent, static: false })
  public brewBrewing: BrewBrewingComponent;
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
      void this.updateBrew();
      return;
    }
    this.brewBrewing?.barPressed(_action);
  }
  public data: Brew = new Brew();
  public settings: Settings;
  /** The keyboard covers the footer, so it goes while the keyboard is shown. */
  public readonly showFooter = signal(true);
  private readonly formStart = signal<BrewFormState | undefined>(undefined);
  /** Until the form has filled itself in, it is marked busy. */
  public readonly filling = computed(() => this.formStart() === undefined);
  private enteredWhileLoading = false;
  /** From the save on, until it failed: the brew is neither saved twice nor given up. */
  private saving = false;
  private readonly discardGuard = injectDiscardGuard({
    question: 'PAGE_BREW_DISCARD_CONFIRM',
    changed: () => this.formChanged(),
    close: () => this.dismiss(),
    discarded: () => this.uiImage.deleteAddedPhotos(this.data),
    saving: () => this.saving,
  });
  @Input('brew') public brew: IBrew;
  constructor() {
    this.settings = this.uiSettingsStorage.getSettings();
    // Moved from ionViewDidEnter, because of Ionic issues with ion-range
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
    if (this.settings.wake_lock) {
      this.uiHelper.deviceKeepAwake();
    }
  }
  public ionViewWillLeave() {
    if (this.settings.wake_lock) {
      this.uiHelper.deviceAllowSleepAgain();
    }
  }

  public brewLoaded(): void {
    this.formStart.set(this.formState());
  }

  // Typing and choosing fire these events, values set by the form do not.
  @HostListener('input')
  @HostListener('ionChange')
  public noteInput(): void {
    if (this.filling()) {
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
    return brewFormChanged(this.formStart(), this.formState(), {
      timerRunning: this.brewBrewing?.timer?.isTimerRunning() === true,
      enteredWhileLoading: this.enteredWhileLoading,
    });
  }

  public confirmDismiss(): Promise<void> {
    return this.discardGuard.confirmDismiss();
  }

  public dismiss(): void {
    this.stopScaleTimer();
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      BrewEditComponent.COMPONENT_ID,
    );
  }
  private stopScaleTimer() {
    const scale: BluetoothScale = this.bleManager.getScale();
    if (scale) {
      scale.setTimer(SCALE_TIMER_COMMAND.STOP);
    }
  }

  public async updateBrew(): Promise<void> {
    if (this.saving) {
      return;
    }
    this.saving = true;
    let saved = false;
    try {
      saved = await this.saveBrew();
    } finally {
      this.saving = saved;
    }
  }

  /** Resolves whether the brew was stored; the form closes then. */
  private async saveBrew(): Promise<boolean> {
    if (this.brewBrewing?.timer?.isTimerRunning()) {
      this.brewBrewing?.timer?.pauseTimer('click');

      await sleep(100);
    }

    const newUnix = moment(this.brewBrewing.customCreationDate).unix();
    if (newUnix !== this.data.config.unix_timestamp) {
      this.data.config.unix_timestamp = newUnix;
    }
    // Editing empties nothing: a value stays when its field is off by now.
    writeBeansToSave(this.data);

    const newGraph = await this.writeNewGraph();
    const flowProfile = this.data.flow_profile;
    if (newGraph) {
      this.data.flow_profile = this.data.getGraphPath();
    }
    if (
      !(await storedOrReported(this.uiAlert, () =>
        this.brewCommands.update(this.data),
      ))
    ) {
      // The form stays open with what was entered.
      this.data.flow_profile = flowProfile;
      await this.dropNewGraph(newGraph);
      return false;
    }
    const graphSaved = await this.takeNewGraph(newGraph);
    await this.deleteUnreferencedFlowProfile();
    await this.uiImage.deleteRemovedPhotos(this.data);

    void this.uiPreparationHelper.doMachineSpecificSyncs(this.data);

    if (
      this.settings.visualizer_active &&
      this.settings.visualizer_upload_automatic
    ) {
      if (this.data.flow_profile && graphSaved) {
        this.visualizerService.uploadToVisualizer(this.data);
      }
    }

    this.brewTracking.trackBrew(this.data);

    this.uiToast.showInfoToast('TOAST_BREW_EDITED_SUCCESSFULLY');
    this.uiAnalytics.trackEvent(
      BREW_TRACKING.TITLE,
      BREW_TRACKING.ACTIONS.EDIT_FINISH,
    );
    this.uiAnalytics.trackEvent(
      BREW_TRACKING.TITLE,
      BREW_TRACKING.ACTIONS.EDIT_FINISH_PREPARATION_TYPE,
      this.data.getPreparation().type,
    );
    this.uiAnalytics.trackEvent(
      BREW_TRACKING.TITLE,
      BREW_TRACKING.ACTIONS.EDIT_FINISH_PREPARATION_STYLE,
      this.data.getPreparation().style_type,
    );
    if (!graphSaved) {
      await this.uiAlert.showMessage(
        'BREW_GRAPH_NOT_SAVED',
        'CARE',
        undefined,
        true,
      );
    }
    this.dismiss();
    return true;
  }

  /**
   * Writes the graph of the form before the brew is stored. A graph the brew
   * already has stays until then, and the new one is written beside it: a
   * save that fails leaves both as they were. A first graph gets its name at
   * once, so nothing can go wrong with it once the brew is stored. Resolves
   * the path, empty when there is nothing to write, undefined when it could
   * not be written.
   */
  private async writeNewGraph(): Promise<string | undefined> {
    const flow = this.brewBrewing?.brewBrewingGraphEl?.flow_profile_raw;
    if (flowPoints(flow) === 0) {
      return '';
    }
    try {
      return await this.brewBrewing.saveFlowProfile(
        this.data.config.uuid,
        !!this.brew?.flow_profile,
      );
    } catch (error) {
      this.uiLog.error('Brew edit - The graph could not be written', error);
      return undefined;
    }
  }

  /** The brew is stored, so its new graph replaces the former one. */
  private async takeNewGraph(path: string | undefined): Promise<boolean> {
    if (!path) {
      return path === '';
    }
    if (path === this.data.flow_profile) {
      return true;
    }
    try {
      await this.uiFileHelper.renameInternalFile(path, this.data.flow_profile);
      return true;
    } catch (error) {
      this.uiLog.error('Brew edit - The graph could not be replaced', error);
      return false;
    }
  }

  private async dropNewGraph(path: string | undefined): Promise<void> {
    if (!path) {
      return;
    }
    try {
      await this.uiFileHelper.deleteInternalFile(path);
    } catch {
      // The next save writes it again; a file that is left over does no harm.
    }
  }

  /**
   * Removes the graph file the brew had when editing started, once the
   * stored brew no longer refers to it. Runs only after the brew was stored,
   * so a failure leaves a file too many and not a brew without its file.
   */
  private async deleteUnreferencedFlowProfile(): Promise<void> {
    const storedFlowProfile = this.brew?.flow_profile;
    if (!storedFlowProfile || storedFlowProfile === this.data.flow_profile) {
      return;
    }
    try {
      await this.uiFileHelper.deleteInternalFile(storedFlowProfile);
    } catch {
      // The brew is stored; a file that is left over does no harm.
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

  public ngOnInit() {
    if (this.brew !== undefined) {
      this.data.initializeByObject(this.brew);
      reconcileFormBeans(this.data);
    }
    this.uiAnalytics.trackEvent(
      BREW_TRACKING.TITLE,
      BREW_TRACKING.ACTIONS.EDIT,
    );
  }
}
