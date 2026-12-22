import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import {
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { bluetoothOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices';
import { SheetCloseButtonComponent } from '../../../components/sheet-close-button/sheet-close-button.component';
import { DeviceCommands } from '../../../stores/devices/device-commands';
import { SettingsEditor } from '../settings-editor';

@Component({
  selector: 'app-settings-popover-bluetooth-actions',
  templateUrl: './settings-popover-bluetooth-actions.component.html',
  styleUrls: ['./settings-popover-bluetooth-actions.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonHeader,
    IonContent,
    IonList,
    IonItem,
    IonLabel,
    IonIcon,
    SheetCloseButtonComponent,
  ],
})
export class SettingsPopoverBluetoothActionsComponent {
  public static COMPONENT_ID = 'settings-popover-bluetooth-actions';

  private readonly editor = new SettingsEditor();
  protected readonly devices = inject(DeviceCommands);
  protected readonly settings = this.editor.settings;
  protected readonly BluetoothTypes = BluetoothTypes;

  public constructor() {
    addIcons({ bluetoothOutline });
  }
}
