import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

import { Observable, of } from 'rxjs';

import { BluetoothTypes } from '../classes/devices';
import { deviceOfMethod } from '../classes/preparationDevice';
import { BluetoothPreparationDevice } from '../classes/preparationDevice/bluetoothPreparationDevice';
import { ConnectedPreparationDevice } from '../classes/preparationDevice/connectedPreparationDevice';
import { GaggimateDevice } from '../classes/preparationDevice/gaggimate/gaggimateDevice';
import { GaggiuinoDevice } from '../classes/preparationDevice/gaggiuino/gaggiuinoDevice';
import { MeticulousDevice } from '../classes/preparationDevice/meticulous/meticulousDevice';
import { Move2Device } from '../classes/preparationDevice/move2/move2Device';
import { PreparationDevice } from '../classes/preparationDevice/preparationDevice';
import { SanremoYOUDevice } from '../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { XeniaDevice } from '../classes/preparationDevice/xenia/xeniaDevice';
import { IPreparation } from '../interfaces/preparation/iPreparation';
import { IConnectedPreparationDevice } from '../interfaces/preparationDevices/iConnectedPreparationDevice';
import { DeepReadonly } from '../stores/core/read-only';
import { machinePageSections } from '../stores/preparations/machine-rules';
import {
  MachinePower,
  xeniaPower,
} from '../stores/preparations/preparation-device-rules';
import { toLegacyPreparation } from '../stores/preparations/preparation.store';
import { CoffeeBluetoothDevicesService } from './coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import {
  AskForAccess,
  LocalNetworkAccess,
} from './local-network-access.service';
import { MachineReading, readMove2 } from './move2-reading';
import { UILog } from './uiLog';

/** How long a machine may take to answer before it counts as unreachable. */
export const MACHINE_ANSWER_MS = 5000;

/** What a check of a machine found. */
export type MachineAnswer = 'ok' | 'timeout' | 'failed' | 'blocked';

/** Pressure and temperature a machine reported. */
export interface MachineValues {
  readonly pressure: number;
  readonly temperature: number;
}

/** A machine the Bluetooth search found. */
export interface FoundMachine {
  readonly id: string;
  readonly name: string;
}

const TIMED_OUT = Symbol('timed out');

/**
 * Talks to the machine of a method for its page and the wizard: is it
 * reachable, is it on, what does it report. Every call ends after
 * {@link MACHINE_ANSWER_MS} at the latest, but {@link MachineLink.connectToRead},
 * and never throws: a machine is reached over the network or Bluetooth, which
 * can fail at any time. Nothing here stores anything.
 */
@Injectable({ providedIn: 'root' })
export class MachineLink {
  private readonly http = inject(HttpClient);
  private readonly bluetooth = inject(CoffeeBluetoothDevicesService);
  private readonly uiLog = inject(UILog);
  private readonly network = inject(LocalNetworkAccess);

  /**
   * The device object of the machine of `preparation`, or of the
   * `connection` the wizard is about to store; none without an address or
   * Bluetooth device.
   */
  public device(
    preparation: DeepReadonly<IPreparation>,
    connection?: DeepReadonly<IConnectedPreparationDevice>,
  ): PreparationDevice | null {
    const legacy = toLegacyPreparation(preparation);
    if (connection) {
      legacy.connectedPreparationDevice = Object.assign(
        new ConnectedPreparationDevice(),
        JSON.parse(JSON.stringify(connection)) as IConnectedPreparationDevice,
      );
    }
    try {
      return deviceOfMethod(this.http, legacy);
    } catch (error) {
      this.uiLog.error('Machine - could not create the device', error);
      return null;
    }
  }

  /** Whether the phone lets the app talk to the machine; asks the user where needed. */
  public allowed(
    preparation: DeepReadonly<IPreparation>,
    ask: AskForAccess,
    connection = preparation.connectedPreparationDevice,
  ): Promise<boolean> {
    return this.network.allowed(
      networkUrl({ connectedPreparationDevice: connection }),
      ask,
    );
  }

  /** Whether a machine on the Wi-Fi answers; for one over Bluetooth see {@link connectToRead}. */
  public async reachable(
    preparation: DeepReadonly<IPreparation>,
    connection?: DeepReadonly<IConnectedPreparationDevice>,
  ): Promise<MachineAnswer> {
    const device = this.device(preparation, connection);
    if (!device) {
      return 'failed';
    }
    if (!(await this.allowed(preparation, 'always', connection))) {
      return 'blocked';
    }
    return this.answer(async () => {
      if ((await device.deviceConnected()) === false) {
        throw new Error('Machine answered that it is not ready');
      }
    });
  }

  /** Whether the machine is on; no answer in time counts as offline. */
  public async readPower(
    preparation: DeepReadonly<IPreparation>,
  ): Promise<MachinePower> {
    if (!(await this.allowed(preparation, 'unasked'))) {
      return 'offline';
    }
    const device = this.device(preparation);
    let power: MachinePower = 'offline';
    const answer = await this.answer(async () => {
      if (device instanceof XeniaDevice) {
        power = xeniaPower(await device.getOverview());
      } else if (device instanceof SanremoYOUDevice) {
        await device.deviceConnected();
        power = device.isTurnedOff() ? 'off' : 'on';
      } else {
        throw new Error('Machine without power control');
      }
    });
    return answer === 'ok' ? power : 'offline';
  }

  /** Switches the machine on or to standby; resolves whether it did. */
  public async switchPower(
    preparation: DeepReadonly<IPreparation>,
    to: 'on' | 'off',
  ): Promise<boolean> {
    if (
      !(await this.network.allowedOrTold(networkUrl(preparation), 'always'))
    ) {
      return false;
    }
    const device = this.device(preparation);
    let switched = false;
    await this.answer(async () => {
      switched = await (to === 'on'
        ? device.turnOnMachine()
        : device.turnOffMachine());
    });
    return switched;
  }

  /** Pressure and temperature as the machine reports them now; none without an answer. */
  public async readValues(
    preparation: DeepReadonly<IPreparation>,
    connection?: DeepReadonly<IConnectedPreparationDevice>,
  ): Promise<MachineValues | undefined> {
    const device = this.device(preparation, connection);
    let values: MachineValues | undefined;
    await this.answer(async () => {
      if (device instanceof SanremoYOUDevice) {
        await new Promise<void>((resolve) => {
          void device.fetchRuntimeData(() => resolve());
        });
        values = {
          pressure: device.getPressure(),
          temperature: device.getTemperature(),
        };
      } else if (device instanceof XeniaDevice) {
        await new Promise<void>((resolve) => {
          void device.fetchPressureAndTemperature(() => resolve());
        });
        values = {
          pressure: device.getPressure(),
          temperature: device.getTemperature(),
        };
      }
    });
    // A machine that answered without its values sent nothing to show.
    return values &&
      Number.isFinite(values.pressure) &&
      Number.isFinite(values.temperature)
      ? values
      : undefined;
  }

  /** See {@link readMove2}, the one machine that is reached over Bluetooth. */
  public connectToRead(
    preparation: DeepReadonly<IPreparation>,
    connection?: DeepReadonly<IConnectedPreparationDevice>,
  ): Observable<MachineReading> {
    const device = this.device(preparation, connection);
    return device instanceof Move2Device
      ? readMove2(device)
      : of({ state: 'failed' });
  }

  /**
   * Whether the phone holds a connection to a machine over Bluetooth, as an open brew does.
   * It asks the phone alone: it neither connects nor sends anything.
   */
  public async isHeld(
    preparation: DeepReadonly<IPreparation>,
  ): Promise<boolean> {
    const device = this.device(preparation);
    try {
      return (
        device instanceof BluetoothPreparationDevice &&
        (await device.deviceConnected())
      );
    } catch {
      // Without Bluetooth nothing is held.
      return false;
    }
  }

  /** Whether a machine that only imports gives its last shot. */
  public async lastShotReadable(
    preparation: DeepReadonly<IPreparation>,
    connection?: DeepReadonly<IConnectedPreparationDevice>,
  ): Promise<boolean> {
    const device = this.device(preparation, connection);
    let readable = false;
    await this.answer(async () => {
      if (device instanceof GaggimateDevice) {
        readable = !!(await device.getRecentShots());
      } else if (device instanceof GaggiuinoDevice) {
        readable = (await device.getLastShotId()) > 0;
      }
    });
    return readable;
  }

  /** How many profiles a Meticulous holds; none without an answer. */
  public async profileCount(
    preparation: DeepReadonly<IPreparation>,
    connection?: DeepReadonly<IConnectedPreparationDevice>,
  ): Promise<number | undefined> {
    const device = this.device(preparation, connection);
    let count: number | undefined;
    await this.answer(async () => {
      if (device instanceof MeticulousDevice) {
        await device.loadProfiles();
        const { length } = device.getProfiles();
        // An empty list is also what a machine without an answer leaves behind.
        if (length === 0) {
          await device.deviceConnected();
        }
        count = length;
      }
    });
    return count;
  }

  /** The machines the Bluetooth search finds; completes when it ends. */
  public searchMachines(): Observable<FoundMachine> {
    return this.bluetooth.scanForDevicesAndReport(
      BluetoothTypes.MACHINE,
    ) as Observable<FoundMachine>;
  }

  /** One the search has just found connects without being searched for again. */
  public justFound(machine: FoundMachine): void {
    BluetoothPreparationDevice.markSeen(machine.id);
  }

  /** Runs `work` with the time a machine has to answer; never throws. */
  private async answer(work: () => Promise<void>): Promise<MachineAnswer> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<typeof TIMED_OUT>((resolve) => {
      timer = setTimeout(() => resolve(TIMED_OUT), MACHINE_ANSWER_MS);
    });
    try {
      const result = await Promise.race([work(), timeout]);
      return result === TIMED_OUT ? 'timeout' : 'ok';
    } catch (error) {
      this.uiLog.error('Machine - no answer', error);
      return 'failed';
    } finally {
      clearTimeout(timer);
    }
  }
}

/** The address of the machine in the network; none over Bluetooth. */
function networkUrl({
  connectedPreparationDevice: { type, url },
}: Pick<DeepReadonly<IPreparation>, 'connectedPreparationDevice'>):
  string | undefined {
  return machinePageSections(type).link === 'bluetooth' ? undefined : url;
}
