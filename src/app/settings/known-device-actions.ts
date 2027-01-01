import { inject } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { BluetoothTypes } from '../../classes/devices/types';
import {
  IKnownBluetoothDevice,
  KnownDeviceKind,
} from '../../interfaces/settings/iKnownBluetoothDevice';
import { Announcer } from '../../services/a11y/announcer.service';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIToast } from '../../services/uiToast';
import { DeviceCommands } from '../../stores/devices/device-commands';
import {
  scaleTitle,
  withoutScaleSetup,
} from '../../stores/settings/scale-role-rules';
import { KnownDeviceSheetComponent } from './known-device-sheet.component';
import { SettingsEditor } from './settings-editor';

/** What renaming and forgetting read of a known device. */
export type KnownDeviceNames = Pick<
  IKnownBluetoothDevice,
  'id' | 'name' | 'type' | 'label'
> & {
  /** The name shown, see deviceTitle. */
  readonly title: string;
  /** The end of the id shown with the name, see shortId. */
  readonly short: string;
  /** Connected now, so forgetting disconnects it; only then it asks first. */
  readonly connected: boolean;
};

/**
 * The sheet of a known device with renaming and forgetting, for the lists
 * of known devices and the page of a scale. Built in their injection context.
 */
export class KnownDeviceActions {
  private readonly modalCtrl = inject(ModalController);
  private readonly translate = inject(TranslateService);
  private readonly tablet = inject(TabletLayoutService).tablet;
  private readonly uiToast = inject(UIToast);
  private readonly announcer = inject(Announcer);
  private readonly devices = inject(DeviceCommands);

  public constructor(private readonly editor: SettingsEditor) {}

  /**
   * Opens the sheet of the device and carries out what was chosen there.
   * `forgotten` runs once the device is gone, e.g. to move the focus.
   */
  public async open(
    kind: KnownDeviceKind,
    device: KnownDeviceNames,
    forgotten: () => void,
  ): Promise<void> {
    const choice = await KnownDeviceSheetComponent.open(
      this.modalCtrl,
      this.tablet(),
      {
        title: device.title,
        deviceId: device.id,
        label: device.label,
        placeholder: device.name || device.type,
        asks: device.connected,
      },
    );
    if (choice?.action === 'rename') {
      await this.rename(kind, device, choice.label);
    } else if (choice?.action === 'forget') {
      await this.forget(kind, device, forgotten);
    }
  }

  private async rename(
    kind: KnownDeviceKind,
    device: KnownDeviceNames,
    label: string,
  ): Promise<void> {
    if (await this.devices.rename(kind, device.id, label)) {
      this.announcer.announce(
        this.translate.instant('KNOWN_DEVICES.RENAMED', {
          name: label || device.name || device.type || device.title,
        }) as string,
      );
    }
  }

  /**
   * At once; a connected device only after asking, as forgetting
   * disconnects it. The message offers to undo it: the device is listed
   * again and in use as before, with the scale roles of before, wherever
   * nothing else took its place meanwhile; a connected one stays
   * disconnected. A scale left over alone becomes the one for everything;
   * the message says so to a screen reader, the row of that scale shows it.
   */
  private async forget(
    kind: KnownDeviceKind,
    device: KnownDeviceNames,
    forgotten: () => void,
  ): Promise<void> {
    const name = `${device.title} · ${device.short}`;
    if (
      device.connected &&
      !(await KnownDeviceSheetComponent.ask(
        this.modalCtrl,
        this.tablet(),
        this.translate.instant('KNOWN_DEVICES.FORGET_ACTIVE_QUESTION', {
          name,
        }) as string,
        this.translate.instant('KNOWN_DEVICES.FORGET_TITLE') as string,
      ))
    ) {
      return;
    }
    const entry = this.devices.known(kind, device.id);
    const settings = this.editor.settings();
    const promoted =
      kind === BluetoothTypes.SCALE
        ? withoutScaleSetup(settings, device.id).promoted
        : undefined;
    const before = this.devices.forgetState(kind);
    if (!(await this.devices.forget(kind, device.id))) {
      return;
    }
    const after = this.devices.forgetState(kind);
    forgotten();
    const said = promoted
      ? (this.translate.instant('SCALE_ROLE.FORGOTTEN_PROMOTED', {
          name,
          other: scaleTitle(settings, promoted),
        }) as string)
      : undefined;
    const undo = await this.uiToast.showUndoToast(
      'KNOWN_DEVICES.FORGOTTEN',
      { name },
      { said },
    );
    if (entry && undo && (await this.devices.restore(entry, before, after))) {
      this.uiToast.announceUndone();
    }
  }
}
