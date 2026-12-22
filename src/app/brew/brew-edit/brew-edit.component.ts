import {
  ChangeDetectionStrategy,
  Component,
  computed,
  forwardRef,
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
import { BrewBrewingComponent } from '../../../components/brews/brew-brewing/brew-brewing.component';
import { BrewDeviceChipComponent } from '../../../components/brews/brew-device-chip/brew-device-chip.component';
import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { BrewBarComponent } from '../../../components/ui/brew-bar/brew-bar.component';
import BREW_TRACKING from '../../../data/tracking/brewTracking';
import { BrewBarAction } from '../../../interfaces/brew/brew-bar';
import { IBrew } from '../../../interfaces/brew/iBrew';
import { CoffeeBluetoothDevicesService } from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { injectDiscardGuard } from '../../../services/discardGuard/discard-guard';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIHelper } from '../../../services/uiHelper';
import { UIImage } from '../../../services/uiImage';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { reconcileFormBeans } from '../../../stores/brews/brew-bean-form-rules';
import { SavedBrew } from '../../../stores/brews/brew-follow-ups';
import {
  brewFormChanged,
  BrewFormState,
  brewFormState,
} from '../../../stores/brews/brew-form-rules';
import { BrewSaveRunner } from '../../../stores/brews/brew-save-runner';
import { SettingsPopoverBluetoothActionsComponent } from '../../settings/settings-popover-bluetooth-actions/settings-popover-bluetooth-actions.component';

declare var window;

@Component({
  selector: 'brew-edit',
  templateUrl: './brew-edit.component.html',
  styleUrls: ['./brew-edit.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    BrewDeviceChipComponent,
    // The graph of the form loads the helper that opens this page.
    forwardRef(() => BrewBrewingComponent),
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
  private readonly uiHelper = inject(UIHelper);
  private readonly saveRunner = inject(BrewSaveRunner);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly bleManager = inject(CoffeeBluetoothDevicesService);
  private readonly uiImage = inject(UIImage);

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
  private readonly saving = signal(false);
  private readonly discardGuard = injectDiscardGuard({
    question: 'PAGE_BREW_DISCARD_CONFIRM',
    changed: () => this.formChanged(),
    close: () => this.dismiss(),
    discarded: () => this.uiImage.deleteAddedPhotos(this.data),
    saving: this.saving,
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

  public updateBrew(): Promise<void> {
    return this.saveRunner.saveForm({
      way: 'edit',
      saving: this.saving,
      store: () => this.storeBrew(),
      close: () => this.dismiss(),
    });
  }

  private async storeBrew(): Promise<SavedBrew | undefined> {
    if (this.brewBrewing?.timer?.isTimerRunning()) {
      this.brewBrewing?.timer?.pauseTimer('click');

      await sleep(100);
    }

    const newUnix = moment(this.brewBrewing.customCreationDate).unix();
    if (newUnix !== this.data.config.unix_timestamp) {
      this.data.config.unix_timestamp = newUnix;
    }
    return this.saveRunner.edit({
      brew: this.data,
      flow: this.brewBrewing.brewBrewingGraphEl?.flow_profile_raw,
      formerGraph: this.brew?.flow_profile,
    });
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
