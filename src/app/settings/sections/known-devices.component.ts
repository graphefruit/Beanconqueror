import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
} from '@angular/core';

import {
  AlertController,
  IonButton,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { createOutline, trashOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices/types';
import { KnownDeviceKind } from '../../../interfaces/settings/iKnownBluetoothDevice';
import { FormatDatePipe } from '../../../pipes/formatDate';
import { UIAlert } from '../../../services/uiAlert';
import { UIToast } from '../../../services/uiToast';
import { DeviceState } from '../../../stores/devices/device-state';
import {
  KnownDeviceRow,
  knownDeviceRows,
  phonePlatform,
} from '../../../stores/settings/known-device-rules';
import {
  scaleTitle,
  withoutScaleSetup,
} from '../../../stores/settings/scale-role-rules';
import { HEADING_OFFSET } from '../group/section-title.component';
import { SettingsDevices } from '../settings-devices';
import { SettingsEditor } from '../settings-editor';

/** What can take focus; an Ionic control takes it with the one in its shadow root. */
const FOCUSABLE = 'button, [tabindex]';

/** Ionic renders a control after Angular; it takes focus once it has. */
function focusWhenShown(element: HTMLElement | null, frames = 30): void {
  if (!element) {
    return;
  }
  (
    element.shadowRoot?.querySelector<HTMLElement>(FOCUSABLE) ?? element
  ).focus();
  // Focus in the shadow root of a host makes the host the active element.
  if (document.activeElement !== element && frames > 0) {
    requestAnimationFrame(() => focusWhenShown(element, frames - 1));
  }
}

/** In the settings no search runs, so only these states are known there. */
function statusKey(row: KnownDeviceRow): string | undefined {
  if (row.status === 'connected') {
    return 'BLUETOOTH_DEVICE_CHOOSER.STATUS.CONNECTED';
  }
  if (row.status === 'other-phone') {
    return 'BLUETOOTH_DEVICE_CHOOSER.STATUS.OTHER_PHONE';
  }
  return row.active
    ? 'BLUETOOTH_DEVICE_CHOOSER.STATUS.NOT_CONNECTED'
    : undefined;
}

/** The known devices of a kind in its settings section, to rename and forget. */
@Component({
  selector: 'app-known-devices',
  templateUrl: './known-devices.component.html',
  styleUrl: './known-devices.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    FormatDatePipe,
    IonButton,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
  ],
})
export class KnownDevicesComponent {
  public readonly kind = input.required<KnownDeviceKind>();
  /** The heading of the list; the page of all kinds names the kind. */
  public readonly heading = input('BLUETOOTH_DEVICE_CHOOSER.KNOWN_DEVICES');

  private readonly alertCtrl = inject(AlertController);
  private readonly translate = inject(TranslateService);
  private readonly deviceState = inject(DeviceState);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  protected readonly belowTitle =
    (inject(HEADING_OFFSET, { optional: true }) ?? 0) > 0;
  private readonly platform = phonePlatform(inject(Platform));

  private readonly editor = new SettingsEditor();
  private readonly devices = new SettingsDevices(this.editor);
  private readonly settings = this.editor.settings;

  protected readonly dateFormat = computed(() => this.settings().date_format);
  protected readonly headingId = computed(
    () => `known-devices-heading-${this.kind()}`,
  );

  protected readonly rows = computed(() => {
    const settings = this.settings();
    const kind = this.kind();
    return knownDeviceRows(
      settings.known_bluetooth_devices ?? [],
      kind,
      settings,
      {
        activeConnected: this.deviceState.connected(kind),
        foundIds: [],
        searching: false,
        platform: this.platform,
      },
    ).map((row) => ({
      ...row,
      showType: row.type !== '' && row.type !== row.title,
      statusKey: statusKey(row),
    }));
  });

  public constructor() {
    addIcons({ createOutline, trashOutline });
  }

  public async rename(row: KnownDeviceRow): Promise<void> {
    const alert = await this.alertCtrl.create({
      header: this.translate.instant('KNOWN_DEVICES.RENAME_TITLE'),
      message: this.translate.instant('KNOWN_DEVICES.RENAME_MESSAGE', {
        name: row.name || row.type || row.id,
      }),
      inputs: [
        {
          name: 'label',
          type: 'text',
          value: row.label,
          placeholder: row.name || row.type,
          attributes: {
            'aria-label': this.translate.instant('KNOWN_DEVICES.LABEL'),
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
      await this.devices.rename(this.kind(), row.id, data?.values?.label ?? '');
    }
  }

  /**
   * After asking; focus then goes to the device at its place, else to Connect
   * or to the note that none is left. Undo lists the device again; the one in
   * use stays disconnected.
   */
  public async forget(row: KnownDeviceRow, index: number): Promise<void> {
    const answer = await this.uiAlert.showConfirm(
      row.active
        ? 'KNOWN_DEVICES.FORGET_ACTIVE_QUESTION'
        : 'KNOWN_DEVICES.FORGET_QUESTION',
      'KNOWN_DEVICES.FORGET_TITLE',
      true,
      { name: row.title },
    );
    const entry = this.devices.known(this.kind(), row.id);
    // A scale left over alone becomes the one for everything; the message says so.
    const settings = this.editor.settings();
    const promoted =
      this.kind() === BluetoothTypes.SCALE
        ? withoutScaleSetup(settings, row.id).promoted
        : undefined;
    const scales = this.devices.scaleState();
    if (answer !== 'YES' || !(await this.devices.forget(this.kind(), row.id))) {
      return;
    }
    this.focusAfterForget(index);
    const message = promoted
      ? this.uiToast.showUndoToast('SCALE_ROLE.FORGOTTEN_PROMOTED', {
          name: row.title,
          other: scaleTitle(settings, promoted),
        })
      : this.uiToast.showUndoToast('KNOWN_DEVICES.FORGOTTEN', {
          name: row.title,
        });
    if (entry && (await message)) {
      if (await this.devices.restore(entry, scales)) {
        this.uiToast.announceUndone();
      }
    }
  }

  private focusAfterForget(index: number): void {
    afterNextRender(
      () => {
        const host = this.host.nativeElement;
        const buttons = host.querySelectorAll<HTMLElement>('.known-rename');
        // The section of the settings page, or the page of the device.
        const list = host.closest(
          'ion-card, app-device-connection, app-known-devices-all',
        );
        focusWhenShown(
          buttons[Math.min(index, buttons.length - 1)] ??
            list?.querySelector<HTMLElement>(
              'ion-item[button], .known-rename, .known-empty',
            ) ??
            null,
        );
      },
      { injector: this.injector },
    );
  }
}
