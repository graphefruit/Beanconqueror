import { inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { BluetoothTypes } from '../../classes/devices';
import { Logger } from '../../classes/devices/common/logger';
import { storedOrReported } from '../../classes/storedOrReported';
import { openSheet } from '../../components/ui/sheet/open-sheet';
import { IKnownBluetoothDevice } from '../../interfaces/settings/iKnownBluetoothDevice';
import { ScaleRole } from '../../interfaces/settings/iScaleSetup';
import { ISettings } from '../../interfaces/settings/iSettings';
import {
  AddedScale,
  BluetoothDeviceChooserPopoverComponent,
} from '../../popover/bluetooth-device-chooser-popover/bluetooth-device-chooser-popover.component';
import { CoffeeBluetoothDevicesService } from '../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { SearchAccess } from '../../services/search-access.service';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../services/uiAlert';
import { UILog } from '../../services/uiLog';
import { DeepReadonly } from '../core/read-only';
import { undoUnchanged } from '../settings/device-rules';
import {
  drinkScaleAgain,
  drinkScalePatch,
  withoutDrinkScale,
} from '../settings/drink-scale-rules';
import {
  activeId,
  inUseFields,
  knownOfKind,
  sameDevice,
  withLabel,
  withoutDevice,
} from '../settings/known-device-rules';
import {
  addedScalePatch,
  differentRoles,
  globalValuesPatch,
  readSetups,
  scaleTypeOf,
  setupOf,
  withoutScaleSetup,
} from '../settings/scale-role-rules';
import { SearchBlocked, SearchProblem } from '../settings/search-blocked-rules';
import {
  SettingsChange,
  SettingsCommands,
} from '../settings/settings-commands';
import { forgottenDevice, SettingsPatch } from '../settings/settings-rules';
import { SettingsStore } from '../settings/settings.store';
import { blockedSearch, DeviceState } from './device-state';
import { leaveTriedScale } from './tried-scale';

type DeviceType =
  | BluetoothTypes.SCALE
  | BluetoothTypes.PRESSURE
  | BluetoothTypes.TEMPERATURE
  | BluetoothTypes.TDS;

interface Device {
  readonly id: keyof ISettings;
  connected(bluetooth: CoffeeBluetoothDevicesService): unknown;
  disconnect(
    bluetooth: CoffeeBluetoothDevicesService,
    id: string,
  ): Promise<boolean>;
}

const DEVICES: Record<DeviceType, Device> = {
  [BluetoothTypes.SCALE]: {
    id: 'scale_id',
    connected: (bluetooth) => bluetooth.getScale(),
    disconnect: (bluetooth, id) => bluetooth.disconnect(id),
  },
  [BluetoothTypes.PRESSURE]: {
    id: 'pressure_id',
    connected: (bluetooth) => bluetooth.getPressureDevice(),
    disconnect: (bluetooth, id) => bluetooth.disconnectPressureDevice(id),
  },
  [BluetoothTypes.TEMPERATURE]: {
    id: 'temperature_id',
    connected: (bluetooth) => bluetooth.getTemperatureDevice(),
    disconnect: (bluetooth, id) => bluetooth.disconnectTemperatureDevice(id),
  },
  [BluetoothTypes.TDS]: {
    id: 'refractometer_id',
    connected: (bluetooth) => bluetooth.getRefractometerDevice(),
    disconnect: (bluetooth, id) => bluetooth.disconnectRefractometerDevice(id),
  },
};

/**
 * Connecting, disconnecting and the log of the Bluetooth devices, for the
 * device sections of the settings page and the device menu. A write that
 * fails is reported to the user.
 */
@Service()
export class DeviceCommands {
  private readonly modalCtrl = inject(ModalController);
  private readonly bluetooth = inject(CoffeeBluetoothDevicesService);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);
  private readonly commands = inject(SettingsCommands);
  private readonly settings = inject(SettingsStore).settings;
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly deviceState = inject(DeviceState);
  private readonly access = inject(SearchAccess);

  /** The chooser connects the device and stores it. */
  public async connect(type: DeviceType): Promise<void> {
    await this.openChooser({ bluetoothTypeSearch: type });
  }

  /**
   * Opens the chooser: from the bottom of a narrow screen, a centred dialog on
   * a wide one. Resolves what it closed with; closed by a swipe, Back or a tap
   * beside it, its search ends as with "Close".
   */
  private async openChooser<T>(
    props: Record<string, unknown>,
  ): Promise<T | undefined> {
    const { data } = await openSheet<T>(this.modalCtrl, {
      component: BluetoothDeviceChooserPopoverComponent,
      id: BluetoothDeviceChooserPopoverComponent.POPOVER_ID,
      props,
      tablet: this.tabletLayout.split(),
      focus: 'title',
    });
    return data;
  }

  /**
   * A device that is not connected is forgotten at once; a connected one
   * only once it was disconnected, else the user is told and it is kept.
   * A forgotten device is still disconnected by its id, which stops a native
   * connecting that waits for it (forgetting first ends the reconnect chain).
   */
  public async disconnect(type: DeviceType): Promise<boolean> {
    const settings = this.settings();
    if (type === BluetoothTypes.SCALE && differentRoles(readSetups(settings))) {
      // With two scales both keep their roles; only the connected one is left.
      const id = this.bluetooth.getScale()?.device_id;
      if (id) {
        await this.disconnectScaleNow(id);
      }
      return true;
    }
    return this.leave(type);
  }

  /**
   * "Add a second scale": the chooser connects it without touching the
   * first one; resolves the added scale, which still needs its role.
   */
  public async chooseSecondScale(): Promise<AddedScale | undefined> {
    const data = await this.openChooser<{ added?: AddedScale }>({
      bluetoothTypeSearch: BluetoothTypes.SCALE,
      addScale: true,
    });
    return data?.added;
  }

  /**
   * Stores the added scale with its role; without a role nothing is stored
   * (it stays among the known devices), it is disconnected and the first
   * scale is connected again.
   */
  public async storeSecondScale(
    added: AddedScale,
    role: ScaleRole | undefined,
  ): Promise<boolean> {
    const settings = this.settings();
    if (
      role &&
      addedScalePatch(settings, added.id, role, added.type) &&
      (await this.change(
        (current) => addedScalePatch(current, added.id, role, added.type) ?? {},
      ))
    ) {
      this.uiLog.log('Second scale added for ' + role);
      this.bluetooth.useScale(added.id);
      return true;
    }
    await leaveTriedScale(this.bluetooth, settings, added.id);
    return false;
  }

  /** "Switch device" for one of two scales: the new one takes its role. */
  public async switchScale(id: string): Promise<void> {
    await this.openChooser({
      bluetoothTypeSearch: BluetoothTypes.SCALE,
      replaceId: id,
    });
  }

  /** Connects one of two scales now, with a search of its own; the result shows in DeviceState. */
  public connectScaleNow(id: string): void {
    const settings = this.settings();
    this.bluetooth
      .connectScale(id, scaleTypeOf(settings, id) ?? settings.scale_type)
      .catch((error: unknown) =>
        this.uiLog.error('Scale could not be connected', error),
      );
  }

  /** "Allow access": asks for what the search for the scale lacks, then connects it. Resolves what still keeps it from searching. */
  public allowScaleSearch(id: string): Promise<SearchBlocked | undefined> {
    return this.searchOn(id, () => this.access.ask());
  }

  /** Back from the settings of the app: connects the scale if that helped, and asks nothing. Resolves as above. */
  public resumeScaleSearch(id: string): Promise<SearchBlocked | undefined> {
    return this.searchOn(id, () => this.access.read());
  }

  private async searchOn(
    id: string,
    look: () => Promise<SearchProblem | undefined>,
  ): Promise<SearchBlocked | undefined> {
    const search = this.deviceState.scaleSearch();
    const problem = await look();
    // Another search, e.g. of a brew, or a connection may have come meanwhile.
    if (search !== this.deviceState.scaleSearch()) {
      return undefined;
    }
    if (problem) {
      this.deviceState.setScaleSearch(blockedSearch(id, problem));
      return this.access.told(problem);
    }
    this.connectScaleNow(id);
    return undefined;
  }

  /** Disconnects one of two scales; it keeps its role. */
  public async disconnectScaleNow(id: string): Promise<void> {
    const disconnected = await this.bluetooth
      .leaveScale(id)
      .catch((error: unknown) => {
        this.uiLog.error('Bluetooth disconnect failed', error);
        return false;
      });
    if (!disconnected) {
      await this.uiAlert.showMessage(
        'BLUETOOTH_DISCONNECT_FAILED',
        undefined,
        undefined,
        true,
      );
    }
  }

  /** What a scale role change may change, to undo it. */
  public inUseState(type: DeviceType): SettingsPatch {
    const settings = this.settings();
    return {
      // The scale that takes over "Everything" replaces them with its own values.
      ...(type === BluetoothTypes.SCALE ? globalValuesPatch(settings) : {}),
      ...inUseFields(settings, type),
    };
  }

  /** What forgetting may change, to undo it; a role change leaves the second scale for the drink alone. */
  public forgetState(type: DeviceType): SettingsPatch {
    const drinkScale = this.settings().drink_scale;
    return {
      ...this.inUseState(type),
      ...(type === BluetoothTypes.SCALE && drinkScale
        ? drinkScaleAgain(drinkScale)
        : {}),
    };
  }

  /**
   * Stores the known scale `id` as the user's own second one for the drink
   * of a filter brew, undefined for none; it is not connected. Resolves what
   * takes that back unless another was chosen since; undefined when nothing was
   * stored, as it weighs filter itself, is not known or saving failed.
   */
  public async setDrinkScale(
    id: string | undefined,
  ): Promise<(() => Promise<boolean>) | undefined> {
    const before = this.settings();
    if (
      !drinkScalePatch(before, id) ||
      !(await this.change((current) => drinkScalePatch(current, id) ?? {}))
    ) {
      return undefined;
    }
    const after: SettingsPatch = { drink_scale: this.settings().drink_scale };
    return () =>
      this.change((current) =>
        undoUnchanged(drinkScaleAgain(before.drink_scale), after, current),
      );
  }

  /**
   * Looks for a scale for the drink: the chooser tries it, then the scale
   * connected before is connected again, also when none was chosen. Resolves
   * as `setDrinkScale`.
   */
  public async searchDrinkScale(): Promise<
    (() => Promise<boolean>) | undefined
  > {
    const before = this.bluetooth.getScale()?.device_id;
    const added = await this.chooseSecondScale();
    if (!added) {
      return undefined;
    }
    const undo = await this.setDrinkScale(added.id);
    await leaveTriedScale(this.bluetooth, this.settings(), added.id, before);
    return undo;
  }

  /**
   * Removes a known device from the list. The device in use is disconnected
   * and forgotten as with `disconnect`; when that fails, it stays listed.
   * Resolves whether it was removed.
   */
  public forget(type: DeviceType, id: string): Promise<boolean> {
    const settings = this.settings();
    const device = { kind: type, id };
    const removed = (current: DeepReadonly<ISettings>): SettingsPatch => ({
      known_bluetooth_devices: withoutDevice(
        current.known_bluetooth_devices ?? [],
        device,
      ) as IKnownBluetoothDevice[],
      ...(type === BluetoothTypes.SCALE ? withoutDrinkScale(current, id) : {}),
    });
    const active = activeId(settings, type);
    const inUse =
      (active !== '' && sameDevice(device, { kind: type, id: active })) ||
      (type === BluetoothTypes.SCALE && !!setupOf(readSetups(settings), id));
    return inUse ? this.leave(type, removed, id) : this.change(removed);
  }

  /**
   * The entry of a known device as listed, e.g. to restore it after `forget`;
   * also the device in use taken over from older settings, not yet stored.
   */
  public known(
    type: DeviceType,
    id: string,
  ): IKnownBluetoothDevice | undefined {
    return knownIn(this.settings(), type, id);
  }

  /**
   * Lists a forgotten device again, as it was stored, with the device in use
   * and the scale roles and values of `before` (`forgetState`). A field is only
   * written back while it still holds what forgetting left (`after`): a device
   * connected or a value changed in the meantime stays.
   */
  public restore(
    entry: IKnownBluetoothDevice,
    before: SettingsPatch = {},
    after: SettingsPatch = {},
  ): Promise<boolean> {
    return this.change((current) => ({
      ...undoUnchanged(before, after, current),
      known_bluetooth_devices: [
        ...withoutDevice(current.known_bluetooth_devices ?? [], entry),
        entry,
      ] as IKnownBluetoothDevice[],
    }));
  }

  /** Stores the user's name of a known device; blank removes it. */
  /** The device in use that older versions did not list is listed with its name. */
  public rename(type: DeviceType, id: string, label: string): Promise<boolean> {
    const device = { kind: type, id };
    return this.change((current) => {
      const list = current.known_bluetooth_devices ?? [];
      const unlisted = list.some((entry) => sameDevice(entry, device))
        ? undefined
        : knownIn(current, type, id);
      return {
        known_bluetooth_devices: withLabel(
          unlisted ? [...list, unlisted] : list,
          device,
          label,
        ) as IKnownBluetoothDevice[],
      };
    });
  }

  /**
   * `disconnect`, storing `patch` with the forgotten device. A scale with a
   * role gives it up; with two scales the one left over is for everything,
   * the scale in use follows the roles and it is connected when none is.
   */
  private async leave(
    type: DeviceType,
    patch?: (current: DeepReadonly<ISettings>) => SettingsPatch,
    deviceId?: string,
  ): Promise<boolean> {
    const device = DEVICES[type];
    const settings = this.settings();
    const id = deviceId ?? (settings[device.id] as string);
    let disconnected = true;
    const connected = this.isConnected(type, id);
    if (id !== '' && connected) {
      disconnected = await device
        .disconnect(this.bluetooth, id)
        .catch((error: unknown) => {
          this.uiLog.error('Bluetooth disconnect failed', error);
          return false;
        });
    }
    if (!disconnected) {
      await this.uiAlert.showMessage(
        'BLUETOOTH_DISCONNECT_FAILED',
        undefined,
        undefined,
        true,
      );
      return false;
    }
    const stored = await this.change((current) => ({
      ...forgotten(current, type, id),
      ...patch?.(current),
    }));
    if (id !== '' && !connected) {
      await this.bluetooth.disconnectById(id, type);
    }
    // The scale left over connects as one scale does; its role alone would not.
    const left = this.settings().scale_id;
    if (
      stored &&
      type === BluetoothTypes.SCALE &&
      left &&
      !this.bluetooth.getScale()
    ) {
      this.connectScaleNow(left);
    }
    return stored;
  }

  /** With two scales the one left may not be the connected one. */
  private isConnected(type: DeviceType, id: string): boolean {
    const connected = DEVICES[type].connected(this.bluetooth);
    if (!connected || type !== BluetoothTypes.SCALE) {
      return !!connected;
    }
    const scaleId = this.bluetooth.getScale()?.device_id;
    return (
      !scaleId || sameDevice({ kind: type, id: scaleId }, { kind: type, id })
    );
  }

  private change(change: SettingsChange): Promise<boolean> {
    return storedOrReported(this.uiAlert, () => this.commands.change(change));
  }

  /**
   * Switches the Bluetooth log through the editor of the switch, which shows
   * it as stored again when saving fails; logging follows what was stored.
   */
  public async switchLog(
    on: boolean,
    editor: { change(change: SettingsChange): Promise<boolean> },
  ): Promise<void> {
    await editor.change({ bluetooth_log: on });
    if (this.settings().bluetooth_log) {
      Logger.enableLog();
    } else {
      Logger.disableLog();
    }
  }
}

function knownIn(
  settings: DeepReadonly<ISettings>,
  type: DeviceType,
  id: string,
): IKnownBluetoothDevice | undefined {
  return knownOfKind(
    settings.known_bluetooth_devices ?? [],
    type,
    settings,
  ).find((entry) => sameDevice(entry, { kind: type, id }));
}

function forgotten(
  settings: DeepReadonly<ISettings>,
  type: DeviceType,
  id: string,
): SettingsPatch {
  if (type === BluetoothTypes.SCALE && Array.isArray(settings.scale_setups)) {
    return withoutScaleSetup(settings, id).patch;
  }
  return forgottenDevice(type);
}
