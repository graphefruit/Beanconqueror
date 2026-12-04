import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';

import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCol,
  IonGrid,
  IonIcon,
  IonLabel,
  IonRow,
  IonText,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { wifiOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { PreparationCustomParametersComponent } from '../../app/preparation/preparation-custom-parameters/preparation-custom-parameters.component';
import { PreparationDeviceType } from '../../classes/preparationDevice';
import { SanremoYOUDevice } from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { XeniaDevice } from '../../classes/preparationDevice/xenia/xeniaDevice';
import { Settings } from '../../classes/settings/settings';
import { storedOrReported } from '../../classes/storedOrReported';
import PREPARATION_TRACKING from '../../data/tracking/preparationTracking';
import { LongPressDirective } from '../../directive/long-press.directive';
import { PREPARATION_ACTION } from '../../enums/preparations/preparationAction';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIHelper } from '../../services/uiHelper';
import { UIImage } from '../../services/uiImage';
import { UILog } from '../../services/uiLog';
import { UIPreparationHelper } from '../../services/uiPreparationHelper';
import { UISettingsStorage } from '../../services/uiSettingsStorage';
import { UIToast } from '../../services/uiToast';
import { hasPhotos } from '../../stores/beans/bean-rules';
import { BrewUsageStore } from '../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../stores/core/read-only';
import { DeleteCommands } from '../../stores/delete-commands';
import { deleteQuestion } from '../../stores/delete-rules';
import { PreparationCommands } from '../../stores/preparations/preparation-commands';
import {
  MachinePower,
  machinePowerMenu,
  switchesMachinePower,
  xeniaPower,
} from '../../stores/preparations/preparation-device-rules';
import {
  hasDeviceConnection,
  preparationIcon,
} from '../../stores/preparations/preparation-rules';
import { toLegacyPreparation } from '../../stores/preparations/preparation.store';
import {
  ActionsPopoverComponent,
  popoverAction,
  popoverDivider,
  popoverHeader,
  PopoverItem,
  popoverStatus,
} from '../actions-popover/actions-popover.component';
import { AsyncImageComponent } from '../async-image/async-image.component';

/** How long the menu waits for the machine before it calls it offline. */
const MACHINE_ANSWER_MS = 5000;

/** What the user is told after switching the machine: done, failed. */
const MACHINE_SWITCH_TOASTS = {
  on: [
    'TOAST_PREPARATION_MACHINE_TURNED_ON_SUCCESSFULLY',
    'TOAST_PREPARATION_MACHINE_TURNED_ON_UNSUCCESSFULLY',
  ],
  off: [
    'TOAST_PREPARATION_MACHINE_TURNED_OFF_SUCCESSFULLY',
    'TOAST_PREPARATION_MACHINE_TURNED_OFF_UNSUCCESSFULLY',
  ],
} as const;

@Component({
  selector: 'preparation-information-card',
  templateUrl: './preparation-information-card.component.html',
  styleUrls: ['./preparation-information-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LongPressDirective,
    AsyncImageComponent,
    TranslatePipe,
    IonCard,
    IonCardContent,
    IonGrid,
    IonRow,
    IonCol,
    IonIcon,
    IonButton,
    IonLabel,
    IonText,
  ],
})
export class PreparationInformationCardComponent {
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly modalController = inject(ModalController);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiToast = inject(UIToast);
  private readonly preparationCommands = inject(PreparationCommands);
  private readonly deleteCommands = inject(DeleteCommands);
  private readonly uiImage = inject(UIImage);
  private readonly uiLog = inject(UILog);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiHelper = inject(UIHelper);
  private readonly brewUsageStore = inject(BrewUsageStore);
  private readonly destroyRef = inject(DestroyRef);

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();

  private readonly usage = computed(() =>
    this.brewUsageStore.byPreparation().get(this.preparation().config.uuid),
  );
  public readonly brewsCount = computed(() => this.usage()?.brews ?? 0);
  public readonly weightCount = computed((): number =>
    this.uiHelper.toFixedIfNecessary(this.usage()?.grindWeight ?? 0, 2),
  );
  public readonly drunkenQuantity = computed((): number =>
    this.uiHelper.toFixedIfNecessary((this.usage()?.quantity ?? 0) / 1000, 2),
  );
  public readonly beansCount = computed(() => this.usage()?.beans.size ?? 0);
  protected readonly photos = computed(() => hasPhotos(this.preparation()));
  protected readonly icon = computed(() =>
    preparationIcon(this.preparation().type),
  );
  protected readonly connected = computed(() =>
    hasDeviceConnection(this.preparation()),
  );

  constructor() {
    addIcons({ wifiOutline });
  }

  private async resetSettings() {
    const settings: Settings = this.uiSettingsStorage.getSettings();
    settings.resetFilter();
    await this.uiSettingsStorage.saveSettings(settings);
  }

  public async show() {
    await this.detail();
  }

  public async turnOnMachine() {
    await this.switchMachine('on');
  }

  public async turnOffMachine() {
    await this.switchMachine('off');
  }

  /** The machine is reached over the network, which can fail at any time. */
  private async switchMachine(to: 'on' | 'off') {
    let switched = false;
    try {
      const device = toLegacyPreparation(
        this.preparation(),
      ).getConnectedDevice();
      switched = await (to === 'on'
        ? device.turnOnMachine()
        : device.turnOffMachine());
    } catch (error) {
      this.uiLog.error(`Preparation - could not turn the machine ${to}`, error);
    }
    this.uiToast.showInfoToast(MACHINE_SWITCH_TOASTS[to][switched ? 0 : 1]);
  }

  /** Asks the machine whether it is on; no answer in time counts as offline. */
  private async readMachinePower(): Promise<MachinePower> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<MachinePower>((resolve) => {
      timer = setTimeout(() => resolve('offline'), MACHINE_ANSWER_MS);
    });
    const stopTimer = this.destroyRef.onDestroy(() => clearTimeout(timer));
    try {
      return await Promise.race([this.askMachinePower(), timeout]);
    } catch {
      // The device logs what went wrong; the menu tells the user.
      return 'offline';
    } finally {
      clearTimeout(timer);
      stopTimer();
    }
  }

  private async askMachinePower(): Promise<MachinePower> {
    const device = toLegacyPreparation(this.preparation()).getConnectedDevice();
    if (
      this.preparation().connectedPreparationDevice.type ===
      PreparationDeviceType.XENIA
    ) {
      return xeniaPower(await (device as XeniaDevice).getOverview());
    }
    const sanremo = device as SanremoYOUDevice;
    await sanremo.deviceConnected();
    return sanremo.isTurnedOff() ? 'off' : 'on';
  }

  public async showPreparationActions(event): Promise<void> {
    event.stopPropagation();
    event.stopImmediatePropagation();
    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.POPOVER_ACTIONS,
    );

    const role = await ActionsPopoverComponent.pick(this.modalController, {
      id: 'preparation-popover-actions',
      openedBy: event,
      items: this.buildPreparationActions(),
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 0.75,
    });
    if (role !== undefined) {
      await this.internalPreparationAction(role as PREPARATION_ACTION);
    }
  }

  private buildPreparationActions(): PopoverItem[] {
    const isEspresso =
      toLegacyPreparation(this.preparation()).getPresetStyleType() ===
      PREPARATION_STYLE_TYPE.ESPRESSO;

    const switchable = switchesMachinePower(
      this.preparation().connectedPreparationDevice,
    );
    const power = signal<MachinePower>('checking');
    if (switchable) {
      void this.readMachinePower().then((answer) => power.set(answer));
    }
    const menu = computed(() => machinePowerMenu(power()));

    return [
      popoverHeader({
        translationKey: 'MACHINE_ACTIONS',
        visible: switchable,
      }),
      // Stays in place and changes its text, so a screen reader reads out the answer.
      popoverStatus({
        translationKey: computed(() => menu().status),
        visible: switchable,
      }),
      popoverAction({
        role: PREPARATION_ACTION.TURN_MACHINE_ON,
        translationKey: 'MACHINE_POWER_ON',
        icon: 'power-outline',
        lines: 'none',
        visible: computed(() => switchable && menu().switchOn),
      }),
      popoverAction({
        role: PREPARATION_ACTION.TURN_MACHINE_OFF,
        translationKey: 'MACHINE_POWER_OFF',
        icon: 'power-outline',
        iconColor: 'var(--ion-color-danger)',
        lines: 'none',
        visible: computed(() => switchable && menu().switchOff),
      }),
      popoverDivider({ visible: switchable }),
      // end of machine actions

      popoverAction({
        role: PREPARATION_ACTION.DETAIL,
        translationKey: 'DETAIL',
        icon: 'beanconqueror-detail',
      }),
      popoverAction({
        role: PREPARATION_ACTION.CUSTOM_PARAMETERS,
        translationKey: 'CUSTOM_PARAMETERS',
        icon: 'beanconqueror-preparation-customize-parameter',
      }),
      popoverAction({
        role: PREPARATION_ACTION.REPEAT,
        translationKey: 'REPEAT',
        icon: 'beanconqueror-repeat',
      }),
      popoverAction({
        role: PREPARATION_ACTION.EDIT,
        translationKey: 'EDIT',
        icon: 'beanconqueror-edit',
      }),
      popoverAction({
        role: PREPARATION_ACTION.SHOW_BREWS,
        translationKey: 'POPOVER_SHOW_BREWS',
        icon: 'beanconqueror-brew',
      }),
      popoverAction({
        role: PREPARATION_ACTION.ARCHIVE,
        translationKey: 'ARCHIVE',
        icon: 'beanconqueror-finished',
        visible: this.preparation().finished === false,
      }),
      popoverAction({
        role: PREPARATION_ACTION.CONNECT_DEVICE,
        translationKey: 'DEVICE_CONNECTION',
        icon: 'wifi-outline',
        visible: isEspresso,
      }),
      popoverAction({
        role: PREPARATION_ACTION.PHOTO_GALLERY,
        translationKey: 'POPOVER_BREWS_OPTION_PHOTO_GALLERY',
        icon: 'beanconqueror-photo-gallery',
        visible: this.photos(),
      }),
      popoverAction({
        role: PREPARATION_ACTION.DELETE,
        translationKey: 'DELETE',
        icon: 'beanconqueror-delete',
      }),
    ];
  }

  public async showPhoto(event) {
    event.stopPropagation();
    event.stopImmediatePropagation();
    await this.viewPhotos();
  }

  private async viewPhotos() {
    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.PHOTO_VIEW,
    );
    await this.uiImage.viewPhotos(toLegacyPreparation(this.preparation()));
  }

  public async internalPreparationAction(action: PREPARATION_ACTION) {
    switch (action) {
      case PREPARATION_ACTION.CUSTOM_PARAMETERS:
        await this.customParameters();
        break;
      case PREPARATION_ACTION.EDIT:
        await this.editPreparation();
        break;
      case PREPARATION_ACTION.REPEAT:
        await this.repeatPreparation();
        break;
      case PREPARATION_ACTION.DELETE:
        await this.deletePreparation();
        break;
      case PREPARATION_ACTION.PHOTO_GALLERY:
        await this.viewPhotos();
        break;
      case PREPARATION_ACTION.ARCHIVE:
        await this.archive();
        break;
      case PREPARATION_ACTION.DETAIL:
        await this.detail();
        break;
      case PREPARATION_ACTION.CONNECT_DEVICE:
        await this.connectDevice();
        break;
      case PREPARATION_ACTION.EDIT_DEVICE_CONNECTION:
        await this.connectDevice();
        break;
      case PREPARATION_ACTION.SHOW_BREWS:
        await this.showBrews();
        break;
      case PREPARATION_ACTION.TURN_MACHINE_ON:
        await this.turnOnMachine();
        break;
      case PREPARATION_ACTION.TURN_MACHINE_OFF:
        await this.turnOffMachine();
        break;
      default:
        break;
    }
  }

  public async customParameters() {
    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.CUSTOM_PARAMETERS,
    );
    const modal = await this.modalController.create({
      component: PreparationCustomParametersComponent,
      componentProps: { preparation: this.preparation() },
      id: PreparationCustomParametersComponent.COMPONENT_ID,
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async connectDevice() {
    await this.uiPreparationHelper.connectDevice(this.preparation());
  }

  public async longPressEditPreparation(event) {
    event.stopPropagation();
    event.stopImmediatePropagation();
    await this.editPreparation();
  }

  public async editPreparation() {
    await this.uiPreparationHelper.editPreparation(this.preparation());
  }

  public async repeatPreparation() {
    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.REPEAT,
    );
    if (
      !(await storedOrReported(
        this.uiAlert,
        async () =>
          (await this.preparationCommands.add(
            this.uiPreparationHelper.copyPreparation(
              toLegacyPreparation(this.preparation()),
            ),
          )) !== undefined,
      ))
    ) {
      return;
    }
    this.uiToast.showInfoToast(
      'TOAST_PREPARATION_METHOD_REPEATED_SUCCESSFULLY',
    );
  }

  public async detail() {
    await this.uiPreparationHelper.detailPreparation(this.preparation());
  }

  public async deletePreparation(): Promise<void> {
    const brews = this.deleteCommands.brewCount(
      'preparation',
      this.preparation().config.uuid,
    );
    const choice = await this.uiAlert.showConfirm(
      deleteQuestion('DELETE_PREPARATION_METHOD_QUESTION', brews),
      'SURE_QUESTION',
      true,
      { count: brews },
    );
    if (choice !== 'YES') {
      return;
    }

    const deletion = await this.uiAlert.withLoadingSpinner(async () => {
      this.uiAnalytics.trackEvent(
        PREPARATION_TRACKING.TITLE,
        PREPARATION_TRACKING.ACTIONS.DELETE,
      );
      const result = await this.deleteCommands.deletePreparation(
        this.preparation().config.uuid,
      );
      if (result === 'deleted') {
        this.uiToast.showInfoToast('TOAST_PREPARATION_DELETED_SUCCESSFULLY');
        await this.resetSettings();
      }
      return result;
    }, 'PLEASE_WAIT_DO_NOT_CLOSE_APP');
    // After 'reported' the user has been told already.
    if (deletion === 'failed') {
      await this.uiAlert.showMessage('ERROR_OCCURED', 'CARE', undefined, true);
    }
  }

  public async archive() {
    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.ARCHIVE,
    );
    const uuid = this.preparation().config.uuid;
    if (
      !(await storedOrReported(this.uiAlert, () =>
        this.preparationCommands.archive(uuid),
      ))
    ) {
      return;
    }
    this.uiToast.showInfoToast('TOAST_PREPARATION_ARCHIVED_SUCCESSFULLY');
    await this.resetSettings();
  }

  public async showBrews() {
    await this.uiBrewHelper.showAssociatedBrews(
      this.preparation().config.uuid,
      'preparation',
    );
  }
}
