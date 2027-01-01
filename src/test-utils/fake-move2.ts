import { Provider } from '@angular/core';

import { Preparation } from '../classes/preparation/preparation';
import {
  deviceOfMethod,
  PreparationDeviceType,
} from '../classes/preparationDevice';
import { Move2Device } from '../classes/preparationDevice/move2/move2Device';
import { PREPARATION_TYPES } from '../enums/preparations/preparationTypes';
import { IPreparation } from '../interfaces/preparation/iPreparation';
import { CoffeeBluetoothDevicesService } from '../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { MachineLink } from '../services/machine-link.service';
import { UILog } from '../services/uiLog';
import { UIPreparationHelper } from '../services/uiPreparationHelper';
import { FakeBle } from './fake-ble';

/** The driver remembers a machine it has seen, so each one has its own id. */
let machines = 0;

/**
 * A Move 2 in reach of the phone: the real driver and the real `MachineLink` on a Bluetooth
 * plugin that only notes what it is asked for.
 */
export class FakeMove2 {
  public readonly ble = new FakeBle();
  public readonly id = `move2-${++machines}`;
  /** Milliseconds a search for it takes. */
  public searchTakes = 0;
  /** What was asked of the connection, in turn. */
  public readonly links: string[] = [];

  /** Call before the component is created; `remove()` ends it. */
  public install(): void {
    this.ble.install();
    this.ble.onLink = (asked) => this.links.push(asked);
    const service = CoffeeBluetoothDevicesService as unknown as {
      getInstance: () => unknown;
    };
    spyOn(service, 'getInstance').and.returnValue({
      enableIOSBluetooth: () => Promise.resolve(),
      findDeviceWithDirectId: () =>
        new Promise((resolve) =>
          setTimeout(() => resolve(true), this.searchTakes),
        ),
    });
  }

  public remove(): void {
    this.ble.uninstall();
    delete (window as { move2Device?: unknown }).move2Device;
  }

  /** `bluetooth` stands in for the service that searches. */
  public providers(bluetooth: unknown = {}): Provider[] {
    return [
      MachineLink,
      { provide: CoffeeBluetoothDevicesService, useValue: bluetooth },
      {
        provide: UIPreparationHelper,
        useValue: {
          getConnectedDevice: (method: Preparation) =>
            deviceOfMethod(undefined, method),
        },
      },
      { provide: UILog, useValue: { error: () => undefined } },
    ];
  }

  /** A method that has this machine, as it is stored. */
  public method(type = PREPARATION_TYPES.MOVE2): IPreparation {
    const preparation = new Preparation();
    preparation.name = 'Move 2';
    preparation.type = type;
    preparation.config.uuid = 'm1';
    preparation.connectedPreparationDevice.type = PreparationDeviceType.MOVE2;
    preparation.connectedPreparationDevice.bluetoothId = this.id;
    preparation.connectedPreparationDevice.bluetoothName = 'MOVE2-4F1A';
    return JSON.parse(JSON.stringify(preparation)) as IPreparation;
  }

  /** The driver of a brew, which has the machine by now. */
  public heldByBrew(): Move2Device {
    const driver = deviceOfMethod(
      undefined,
      this.method() as unknown as Preparation,
    ) as Move2Device;
    void driver.connect();
    return driver;
  }

  /** How many commands it got. */
  public get writes(): number {
    return this.ble.written.length;
  }

  public get connects(): number {
    return this.links.filter((link) => link === 'connect').length;
  }

  public get isFree(): boolean {
    return this.links.at(-1) !== 'connect';
  }

  public reportPressure(bar: number): void {
    const value = Math.round(bar * 1000);
    this.ble.notify([value >> 8, value & 0xff], Move2Device.PRESSURE_CHAR_UUID);
  }

  public reportTemperature(degrees: number): void {
    const packet = [
      0,
      12,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      degrees >> 8,
      degrees & 0xff,
    ];
    this.ble.notify(packet, Move2Device.TEMPERATURE_CHAR_UUID);
  }
}
