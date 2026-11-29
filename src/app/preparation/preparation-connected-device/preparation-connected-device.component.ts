import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  inject,
  input,
  OnInit,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonBadge,
  IonButton,
  IonCard,
  IonCardContent,
  IonCheckbox,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonRange,
  IonSelect,
  IonSelectOption,
  IonToggle,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkCircleOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices/types';
import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { storedOrReported } from '../../../classes/storedOrReported';
import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { SelectLabelDirective } from '../../../directive/select-label.directive';
import { environment } from '../../../environments/environment';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { ToFixedPipe } from '../../../pipes/toFixed';
import { BluetoothDeviceChooserPopoverComponent } from '../../../popover/bluetooth-device-chooser-popover/bluetooth-device-chooser-popover.component';
import { UIAlert } from '../../../services/uiAlert';
import { UILog } from '../../../services/uiLog';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIToast } from '../../../services/uiToast';
import { DeepReadonly } from '../../../stores/core/read-only';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import {
  completedConnection,
  deviceParams,
  initialConnection,
  turnOnMachineSettings,
} from '../../../stores/preparations/preparation-device-rules';
import { toLegacyPreparation } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';

@Component({
  selector: 'app-preparation-connected-device',
  templateUrl: './preparation-connected-device.component.html',
  styleUrls: ['./preparation-connected-device.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    ToFixedPipe,
    IonHeader,
    IonContent,
    IonButton,
    IonIcon,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonCard,
    IonCardContent,
    IonItem,
    IonSelect,
    SelectLabelDirective,
    IonSelectOption,
    IonInput,
    IonLabel,
    IonBadge,
    IonRange,
    RangeNameDirective,
    IonCheckbox,
    IonFooter,
    IonToggle,
  ],
})
export class PreparationConnectedDeviceComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly preparationCommands = inject(PreparationCommands);
  private readonly settingsStore = inject(SettingsStore);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly uiToast = inject(UIToast);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);

  public static readonly COMPONENT_ID = 'preparation-connected-device';
  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  /**
   * A copy of the dialog's own, whose connection the form changes and
   * stores; checking the connection needs the model.
   */
  public data: Preparation = new Preparation();
  public PREPARATION_DEVICE_TYPE = PreparationDeviceType;
  /**
   * The saves started so far. A blur saves after the dialog is already
   * closing, and the barista mode reads the stored connection once it closes.
   */
  private pendingSaves: Promise<unknown> = Promise.resolve();

  public ENVIRONMENT_PARAMS = environment;

  public pinFormatter(value: number): string {
    const parsedFloat = parseFloat(String(value));
    if (isNaN(parsedFloat)) {
      return `${0}`;
    }
    const newValue = +parsedFloat.toFixed(2);
    return `${newValue}`;
  }
  constructor() {
    addIcons({ checkmarkCircleOutline });
  }

  public ngOnInit(): void {
    this.data = toLegacyPreparation(this.preparation());
    Object.assign(
      this.data.connectedPreparationDevice,
      initialConnection(this.data.type, this.data.connectedPreparationDevice),
    );
  }

  public async dismiss(): Promise<void> {
    await this.pendingSaves;
    await this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      PreparationConnectedDeviceComponent.COMPONENT_ID,
    );
  }

  public deviceTypeChanged(): Promise<void> {
    this.data.connectedPreparationDevice.customParams = deviceParams(
      this.data.connectedPreparationDevice.type,
    );
    return this.save();
  }

  /**
   * Stores the connection, with its address completed unless only the
   * Bluetooth device changed, and turns on the settings a machine needs.
   */
  public save(_checkURL: boolean = true): Promise<void> {
    const saving = this.store(_checkURL);
    // A save that throws still rejects to its caller; closing goes on.
    this.pendingSaves = Promise.all([
      this.pendingSaves,
      saving.catch(() => undefined),
    ]);
    return saving;
  }

  private async store(_checkURL: boolean): Promise<void> {
    // The controls hand their value to the form only after their change event.
    await new Promise((resolve) => setTimeout(resolve, 150));
    if (_checkURL) {
      Object.assign(
        this.data.connectedPreparationDevice,
        completedConnection(this.data.connectedPreparationDevice),
      );
      this.changeDetectorRef.markForCheck();
    }
    const saved = await storedOrReported(this.uiAlert, () =>
      this.preparationCommands.saveConnectedDevice(this.data),
    );
    if (
      saved &&
      this.data.connectedPreparationDevice.type !== PreparationDeviceType.NONE
    ) {
      await storedOrReported(this.uiAlert, () =>
        this.settingsStore.update(turnOnMachineSettings),
      );
    }
  }

  public async checkURL(): Promise<void> {
    try {
      const connectedDevice = this.uiPreparationHelper.getConnectedDevice(
        this.data,
      );
      if (!connectedDevice) {
        return;
      }
      await connectedDevice.deviceConnected();
    } catch (error) {
      this.uiLog.error('Preparation device - Check connection failed', error);
      await this.uiAlert.showMessage(
        'PREPARATION_DEVICE.CONNECTION.UNSUCCESFULLY',
        undefined,
        undefined,
        true,
      );
      return;
    }
    await this.uiToast.showInfoToastBottom(
      'PREPARATION_DEVICE.CONNECTION.SUCCESFULLY',
    );
  }

  public async searchMachineDevice(): Promise<void> {
    let device: { id: string; name: string } | undefined;
    try {
      const modal = await this.modalController.create({
        component: BluetoothDeviceChooserPopoverComponent,
        id: BluetoothDeviceChooserPopoverComponent.POPOVER_ID,
        componentProps: { bluetoothTypeSearch: BluetoothTypes.MACHINE },
      });
      await modal.present();
      const { data } = await modal.onWillDismiss<{
        device?: { id: string; name: string };
      }>();
      device = data?.device;
    } catch (error) {
      this.uiLog.error('Preparation device - Bluetooth search failed', error);
      await this.uiAlert.showMessage(
        'PREPARATION_DEVICE.CONNECTION.SEARCH_FAILED',
        undefined,
        undefined,
        true,
      );
      return;
    }
    if (device) {
      this.data.connectedPreparationDevice.bluetoothId = device.id;
      this.data.connectedPreparationDevice.bluetoothName = device.name;
      this.changeDetectorRef.markForCheck();
      await this.save(false);
    }
  }

  public disconnectMachineDevice(): Promise<void> {
    this.data.connectedPreparationDevice.bluetoothId = '';
    this.data.connectedPreparationDevice.bluetoothName = '';
    return this.save(false);
  }
}
