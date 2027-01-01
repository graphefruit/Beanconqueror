import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
} from '@angular/core';

import { IonItem, IonLabel, IonList, Platform } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { BluetoothTypes } from '../../../classes/devices/types';
import { KnownDeviceKind } from '../../../interfaces/settings/iKnownBluetoothDevice';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { DeviceState } from '../../../stores/devices/device-state';
import {
  deviceLine,
  KnownDeviceRow,
  knownDeviceRows,
  KnownRowWord,
  knownRowWord,
  phonePlatform,
} from '../../../stores/settings/known-device-rules';
import {
  readSetups,
  ROLE_NAME_KEYS,
} from '../../../stores/settings/scale-role-rules';
import { DEVICE_KIND_TITLE } from '../../profile/devices/devices';
import { SectionCardComponent } from '../group/section-card.component';
import { KnownDeviceActions } from '../known-device-actions';
import { SettingsEditor } from '../settings-editor';

/** The word of a row; in the settings no search runs, so only these. */
export const KNOWN_ROW_WORD_KEYS: Readonly<Record<KnownRowWord, string>> = {
  connected: 'BLUETOOTH_DEVICE_CHOOSER.STATUS.CONNECTED',
  'in-use': 'KNOWN_DEVICES.IN_USE',
  'other-phone': 'BLUETOOTH_DEVICE_CHOOSER.STATUS.OTHER_PHONE',
};

/**
 * The known devices of a kind: each a row with its name and below it the
 * end of its id, the role of one of two scales and a word only where the
 * device is not just lying idle. A row opens the sheet with the whole id,
 * renaming and forgetting.
 */
@Component({
  selector: 'app-known-devices',
  templateUrl: './known-devices.component.html',
  styleUrl: './known-devices.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, SectionCardComponent, IonItem, IonLabel, IonList],
})
export class KnownDevicesComponent {
  public readonly kind = input.required<KnownDeviceKind>();
  /** The heading of the list; the page of all kinds names the kind. */
  public readonly heading = input('BLUETOOTH_DEVICE_CHOOSER.KNOWN_DEVICES');
  /** The sign before the heading; the page of all kinds gives that of the kind. */
  public readonly icon = input('albums-outline');
  /** On the page of the kind: its status card names the state of the device in use. */
  public readonly quiet = input(false);

  private readonly translate = inject(TranslateService);
  private readonly deviceState = inject(DeviceState);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly platform = phonePlatform(inject(Platform));

  private readonly editor = new SettingsEditor();
  private readonly actions = new KnownDeviceActions(this.editor);
  private readonly settings = this.editor.settings;

  protected readonly headingId = computed(
    () => `known-devices-heading-${this.kind()}`,
  );

  protected readonly rows = computed(() => {
    const settings = this.settings();
    const kind = this.kind();
    // Only beside a second scale a role tells the scales apart.
    const setups =
      kind === BluetoothTypes.SCALE ? readSetups(settings) : undefined;
    const roles = setups && setups.length > 1 ? setups : [];
    return knownDeviceRows(
      settings.known_bluetooth_devices ?? [],
      kind,
      settings,
      {
        connectedId: this.deviceState.connectedId(kind),
        foundIds: [],
        searching: false,
        platform: this.platform,
      },
    ).map((row) => {
      const setup = roles.find(
        (each) => each.id.toLowerCase() === row.id.toLowerCase(),
      );
      const role = setup
        ? (this.translate.instant(
            setup.role === 'all' ? 'SCALE_ROLE.ROW_ALL' : 'SCALE_ROLE.ROW',
            { role: this.translate.instant(ROLE_NAME_KEYS[setup.role]) },
          ) as string)
        : undefined;
      const word = knownRowWord(row, {
        roleShown: !!setup,
        quiet: this.quiet(),
      });
      // Without name and type the kind names it; its id is in the sheet.
      const shownTitle =
        row.title === row.id
          ? (this.translate.instant(DEVICE_KIND_TITLE[kind]) as string)
          : row.title;
      return {
        ...row,
        shownTitle,
        ...deviceLine(
          shownTitle,
          row.short,
          [role],
          word && (this.translate.instant(KNOWN_ROW_WORD_KEYS[word]) as string),
        ),
      };
    });
  });

  /**
   * The sheet of the device; after forgetting the focus goes to the next
   * device of the kind, else the one before, else to the heading or what
   * the page offers then (KnownDeviceActions.open).
   */
  public open(
    row: KnownDeviceRow & { readonly shownTitle: string },
    index: number,
  ): Promise<void> {
    return this.actions.open(
      this.kind(),
      {
        ...row,
        title: row.shownTitle,
        connected: row.status === 'connected',
      },
      () => this.focusAfterForget(index),
    );
  }

  private focusAfterForget(index: number): void {
    focusAfterRender(this.injector, () => {
      const host = this.host.nativeElement;
      const rows = host.querySelectorAll<HTMLElement>('.known-row');
      // The page of the device, or the page of all known devices.
      const page = host.closest(
        'app-device-connection, app-scale-setup, app-known-devices-all',
      );
      return (
        rows[Math.min(index, rows.length - 1)] ??
        page?.querySelector<HTMLElement>(
          '.device-connect, .known-row, .known-empty ion-button',
        )
      );
    });
  }
}
