import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { IonChip, IonIcon, IonLabel } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { bluetoothOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { PreparationDeviceType } from '../../../classes/preparationDevice';
import type { BrewBrewingPreparationDeviceComponent } from '../brew-brewing-preparation-device/brew-brewing-preparation-device.component';

interface DeviceLook {
  logo: string;
  /** The Sanremo logo has no space of its own on the right. */
  connectionMargin: string;
  bluetooth: boolean;
}

const LOOKS: Partial<Record<PreparationDeviceType, DeviceLook>> = {
  [PreparationDeviceType.METICULOUS]: {
    logo: 'beanconqueror-meticulous-logo',
    connectionMargin: '-10px',
    bluetooth: false,
  },
  [PreparationDeviceType.SANREMO_YOU]: {
    logo: 'beanconqueror-sanremo-you-logo',
    connectionMargin: '0px',
    bluetooth: false,
  },
  [PreparationDeviceType.XENIA]: {
    logo: 'beanconqueror-xenia-logo',
    connectionMargin: '-10px',
    bluetooth: false,
  },
  [PreparationDeviceType.GAGGIUINO]: {
    logo: 'beanconqueror-gaggiuino-logo',
    connectionMargin: '-10px',
    bluetooth: false,
  },
  [PreparationDeviceType.MOVE2]: {
    logo: 'beanconqueror-profitec-logo',
    connectionMargin: '-10px',
    bluetooth: true,
  },
  [PreparationDeviceType.GAGGIMATE]: {
    logo: 'beanconqueror-gaggimate-logo',
    connectionMargin: '-10px',
    bluetooth: false,
  },
};

interface Chip {
  connected: boolean;
  turnedOff: boolean;
  look: DeviceLook | undefined;
  connectionIcon: string;
}

/** The toolbar chip of the brew form that tells whether its machine is connected. */
@Component({
  selector: 'brew-device-chip',
  imports: [IonChip, IonIcon, IonLabel, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The chip stays a direct item of the toolbar buttons, as before.
  styles: ':host { display: contents; }',
  template: `
    @if (chip(); as c) {
      <ion-chip
        role="img"
        [attr.aria-label]="
          ('PREPARATION_DEVICE_CONNECTION' | translate) +
          ': ' +
          ((c.connected ? 'CONNECTED' : 'DISCONNECTED') | translate) +
          (c.turnedOff
            ? ', ' + ('PREPARATION_DEVICE_TURNED_OFF' | translate)
            : '')
        "
        outline="true"
        [class]="c.connected ? 'machine-connected' : 'machine-disconnected'"
      >
        @if (c.look; as look) {
          <ion-icon aria-hidden="true" [name]="look.logo" size="large" />
          <ion-icon
            aria-hidden="true"
            [style.margin-left]="look.connectionMargin"
            color="dark"
            [name]="c.connectionIcon"
          />
          @if (c.turnedOff) {
            <ion-label style="margin-left: 4px">{{
              'PREPARATION_DEVICE_TURNED_OFF' | translate
            }}</ion-label>
          }
        }
      </ion-chip>
    }
  `,
})
export class BrewDeviceChipComponent {
  public readonly device = input<
    BrewBrewingPreparationDeviceComponent | undefined
  >();

  protected readonly chip = computed<Chip | undefined>(() => {
    const device = this.device();
    if (!device?.uiHasAPreparationDeviceSet) {
      return undefined;
    }
    const connected = device.uiPreparationDeviceConnected === true;
    const look = LOOKS[device.uiPreparationDeviceType];
    let connectionIcon = connected
      ? 'beanconqueror-wifi'
      : 'beanconqueror-no-wifi';
    if (look?.bluetooth) {
      connectionIcon = 'bluetooth-outline';
    }
    return {
      connected,
      turnedOff: connected && device.uiPreparationDeviceTurnedOff,
      look,
      connectionIcon,
    };
  });

  constructor() {
    addIcons({ bluetoothOutline });
  }
}
