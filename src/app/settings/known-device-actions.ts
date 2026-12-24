import { inject } from '@angular/core';

import { AlertController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { BluetoothTypes } from '../../classes/devices/types';
import {
  IKnownBluetoothDevice,
  KnownDeviceKind,
} from '../../interfaces/settings/iKnownBluetoothDevice';
import { UIAlert } from '../../services/uiAlert';
import { UIToast } from '../../services/uiToast';
import { DeviceCommands } from '../../stores/devices/device-commands';
import {
  scaleTitle,
  withoutScaleSetup,
} from '../../stores/settings/scale-role-rules';
import { SettingsEditor } from './settings-editor';

/** What renaming and forgetting read of a known device. */
export type KnownDeviceNames = Pick<
  IKnownBluetoothDevice,
  'id' | 'name' | 'type' | 'label'
> & {
  /** The name shown, see deviceTitle. */
  readonly title: string;
};

/**
 * Renaming and forgetting a known device after asking, for the list of
 * known devices and the page of a scale. Built in their injection context.
 */
export class KnownDeviceActions {
  private readonly alertCtrl = inject(AlertController);
  private readonly translate = inject(TranslateService);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);
  private readonly devices = inject(DeviceCommands);

  public constructor(private readonly editor: SettingsEditor) {}

  public async rename(
    kind: KnownDeviceKind,
    device: KnownDeviceNames,
  ): Promise<void> {
    const alert = await this.alertCtrl.create({
      header: this.translate.instant('KNOWN_DEVICES.RENAME_TITLE'),
      message: this.translate.instant('KNOWN_DEVICES.RENAME_MESSAGE', {
        name: device.name || device.type || device.id,
      }),
      inputs: [
        {
          name: 'label',
          type: 'text',
          value: device.label,
          placeholder: device.name || device.type,
          attributes: {
            'aria-label': this.translate.instant(
              'KNOWN_DEVICES.RENAME_INPUT_A11Y',
            ),
            maxlength: 40,
          },
        },
      ],
      buttons: [
        { text: this.translate.instant('CANCEL'), role: 'cancel' },
        { text: this.translate.instant('SAVE'), role: 'confirm' },
      ],
    });
    await alert.present();
    const { role, data } = await alert.onDidDismiss<{
      values?: { label?: string };
    }>();
    if (role === 'confirm') {
      await this.devices.rename(kind, device.id, data?.values?.label ?? '');
    }
  }

  /**
   * After asking. `forgotten` runs once the device is gone, e.g. to move the
   * focus; the message then offers to undo it. Undo lists the device again
   * with the scale roles of before; the one in use stays disconnected. A
   * scale left over alone becomes the one for everything; the message says so.
   */
  public async forget(
    kind: KnownDeviceKind,
    /** `connected`: connected now, so forgetting disconnects it. */
    device: KnownDeviceNames & { readonly connected: boolean },
    forgotten: () => void,
  ): Promise<void> {
    const answer = await this.uiAlert.showConfirm(
      device.connected
        ? 'KNOWN_DEVICES.FORGET_ACTIVE_QUESTION'
        : 'KNOWN_DEVICES.FORGET_QUESTION',
      'KNOWN_DEVICES.FORGET_TITLE',
      true,
      { name: device.title },
    );
    const entry = this.devices.known(kind, device.id);
    const settings = this.editor.settings();
    const promoted =
      kind === BluetoothTypes.SCALE
        ? withoutScaleSetup(settings, device.id).promoted
        : undefined;
    const before = this.devices.scaleState();
    if (answer !== 'YES' || !(await this.devices.forget(kind, device.id))) {
      return;
    }
    const after = this.devices.scaleState();
    forgotten();
    const message = promoted
      ? this.uiToast.showUndoToast('SCALE_ROLE.FORGOTTEN_PROMOTED', {
          name: device.title,
          other: scaleTitle(settings, promoted),
        })
      : this.uiToast.showUndoToast('KNOWN_DEVICES.FORGOTTEN', {
          name: device.title,
        });
    if (entry && (await message)) {
      if (await this.devices.restore(entry, before, after)) {
        this.uiToast.announceUndone();
      }
    }
  }
}
