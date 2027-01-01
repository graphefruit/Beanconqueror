import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
} from '@angular/core';

import { IonItem, IonLabel } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { KnownDeviceKind } from '../../../interfaces/settings/iKnownBluetoothDevice';
import { UIAlert } from '../../../services/uiAlert';
import { UIToast } from '../../../services/uiToast';
import {
  deviceReset,
  undoUnchanged,
} from '../../../stores/settings/device-rules';
import { SettingsPatch } from '../../../stores/settings/settings-rules';
import { SettingsEditor } from '../../settings/settings-editor';
import { DEVICE_KIND_TITLE } from './devices';

/**
 * "Reset to defaults" for the values of one device: asks first, writes
 * once and offers to undo. The device in use, its known devices and the logs
 * stay (`DEVICE_RESET_FIELDS`).
 */
@Component({
  selector: 'app-device-reset',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonItem, IonLabel],
  template: `
    <ion-item button detail="false" lines="none" (click)="reset()">
      <ion-label class="ion-text-wrap">
        {{ 'DEVICES.RESET' | translate }}
        <p class="bq-state">{{ 'DEVICES.RESET_DESCRIPTION' | translate }}</p>
      </ion-label>
    </ion-item>
  `,
})
export class DeviceResetComponent {
  public readonly kind = input.required<KnownDeviceKind>();
  /** After the values were written, by the reset or its undo. */
  public readonly changed = output<SettingsPatch>();

  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);
  private readonly translate = inject(TranslateService);
  private readonly editor = new SettingsEditor();

  public async reset(): Promise<void> {
    const name = this.translate.instant(
      DEVICE_KIND_TITLE[this.kind()],
    ) as string;
    const { reset, undo, changed } = deviceReset(
      this.editor.settings(),
      this.kind(),
    );
    if (changed === 0) {
      await this.uiToast.showNoteToast('DEVICES.RESET_NOTHING');
      return;
    }
    const answer = await this.uiAlert.showConfirmWithYesNoTranslation(
      'DEVICES.RESET_QUESTION',
      'DEVICES.RESET_TITLE',
      'RESET',
      'CANCEL',
      true,
      { name, count: changed },
    );
    if (answer !== 'YES' || !(await this.editor.change(reset))) {
      return;
    }
    this.changed.emit(reset);
    if (!(await this.uiToast.showUndoToast('DEVICES.RESET_DONE', { name }))) {
      return;
    }
    const back = undoUnchanged(undo, reset, this.editor.settings());
    if (await this.editor.change(back)) {
      this.changed.emit(back);
      this.uiToast.announceUndone();
    }
  }
}
