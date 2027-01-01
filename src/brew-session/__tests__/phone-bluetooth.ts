import { EventEmitter } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Observable } from 'rxjs';

import { AppComponent } from '../../app/app.component';
import { ISettings } from '../../interfaces/settings/iSettings';
import { CoffeeBluetoothDevicesService } from '../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { GrinderConnection } from '../../services/coffeeBluetoothDevices/grinder-connection';
import { UIHelper } from '../../services/uiHelper';
import { UILog } from '../../services/uiLog';
import { UISettingsStorage } from '../../services/uiSettingsStorage';
import { BrewRecordings } from '../../stores/brews/brew-recordings';
import { DeviceState } from '../../stores/devices/device-state';
import { FakeBleDevice, FakeBluetooth } from '../../test-utils/fake-bluetooth';
import { BleScale } from './ble-scales';
import {
  BlePressureSensor,
  BleRefractometer,
  BleThermometer,
} from './ble-sensors';

/** Devices the app knows and reaches over Bluetooth, each through its real driver. */
export interface NearbyDevices {
  readonly scale?: BleScale;
  readonly pressure?: BlePressureSensor;
  readonly thermometer?: BleThermometer;
  readonly refractometer?: BleRefractometer;
}

/** The part of the app component that follows the app into the background. */
interface AppInBackground {
  __attachOnDevicePause(): void;
  __attachOnDeviceResume(): void;
}

/** The devices as the settings of the app name them. */
export function knownDevices({
  scale,
  pressure,
  thermometer,
  refractometer,
}: NearbyDevices): Partial<ISettings> {
  return {
    ...(scale && { scale_id: scale.peripheral.id, scale_type: scale.type }),
    ...(pressure && {
      pressure_id: pressure.peripheral.id,
      pressure_type: pressure.type,
    }),
    ...(thermometer && {
      temperature_id: thermometer.peripheral.id,
      temperature_type: thermometer.type,
    }),
    ...(refractometer && {
      refractometer_id: refractometer.peripheral.id,
      refractometer_type: refractometer.type,
    }),
  };
}

/** The events of a device that someone listens to. */
export function heardEvents(device: object): string[] {
  return Object.entries(device)
    .filter(
      ([name, event]) =>
        event instanceof EventEmitter &&
        event.observed &&
        // The service of the app hears that as long as the scale is connected, with or without a brew.
        name !== 'connectionLost',
    )
    .map(([name]) => name);
}

/**
 * The Bluetooth of the app on a phone with devices around it: its real service
 * finds, connects and loses them, and their real drivers do the talking.
 */
export class PhoneBluetooth {
  private readonly radio = new FakeBluetooth();
  /** How many listen to devices that come and go. */
  private listeners = 0;
  /** The drivers the app was given, also those of a lost connection. */
  private drivers: () => object[] = () => [];
  private readonly instanceBefore = CoffeeBluetoothDevicesService.instance;
  private followsApp = false;

  public constructor(private readonly nearby: NearbyDevices) {}

  public install(): void {
    this.radio.install(Object.values(this.nearby));
    spyOn(Capacitor, 'getPlatform').and.returnValue('android');
  }

  /** Connects the known devices as the app does at its start. */
  public connect(): void {
    const service = TestBed.inject(CoffeeBluetoothDevicesService);
    this.watch(service);
    const { scale, pressure, thermometer, refractometer } = this.nearby;
    if (scale) {
      void service.autoConnectScale(scale.type, scale.peripheral.id);
    }
    if (pressure) {
      void service.autoConnectPressureDevice(
        pressure.type,
        pressure.peripheral.id,
      );
    }
    if (thermometer) {
      void service.autoConnectTemperatureDevice(
        thermometer.type,
        thermometer.peripheral.id,
      );
    }
    if (refractometer) {
      void service.autoConnectRefractometerDevice(
        refractometer.type,
        refractometer.peripheral.id,
      );
    }
  }

  /** What the app told the devices as they connected is no part of a brew. */
  public forgetCommands(): void {
    Object.values(this.nearby).forEach((device: FakeBleDevice) =>
      device.forgetCommands(),
    );
  }

  /** The phone shows another app, or this one again. */
  public async showApp(shown: boolean): Promise<void> {
    if (!this.followsApp) {
      this.followsApp = true;
      await this.followApp();
    }
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => !shown,
    });
    try {
      document.dispatchEvent(new Event('visibilitychange'));
    } finally {
      delete (document as { hidden?: boolean }).hidden;
    }
  }

  /** What still listens to a device, or for one. */
  public running(): string[] {
    return [
      ...this.drivers().flatMap(heardEvents),
      ...(this.listeners > 0 ? ['Bluetooth'] : []),
    ];
  }

  public uninstall(): void {
    this.radio.uninstall();
    CoffeeBluetoothDevicesService.instance = this.instanceBefore;
    if (this.followsApp) {
      void App.removeAllListeners();
    }
  }

  private watch(service: CoffeeBluetoothDevicesService): void {
    const state = TestBed.inject(DeviceState);
    const handedOver = [
      spyOn(state, 'setScale').and.callThrough(),
      spyOn(state, 'setPressureDevice').and.callThrough(),
      spyOn(state, 'setTemperatureDevice').and.callThrough(),
      spyOn(state, 'setRefractometerDevice').and.callThrough(),
    ];
    this.drivers = () =>
      handedOver
        .flatMap((spy: jasmine.Spy) => spy.calls.allArgs())
        .flat()
        .filter((driver): driver is object => !!driver);
    const events = service.attachOnEvent();
    spyOn(service, 'attachOnEvent').and.callFake(
      () =>
        new Observable((subscriber) => {
          this.listeners++;
          const subscription = events.subscribe(subscriber);
          return () => {
            this.listeners--;
            subscription.unsubscribe();
          };
        }),
    );
  }

  /** The app itself is too much for a brew; this is what it does with the devices. */
  private async followApp(): Promise<void> {
    const app = Object.assign(
      Object.create(AppComponent.prototype) as AppInBackground,
      {
        bleManager: TestBed.inject(CoffeeBluetoothDevicesService),
        grinder: TestBed.inject(GrinderConnection),
        platform: TestBed.inject(Platform),
        uiHelper: TestBed.inject(UIHelper),
        uiLog: TestBed.inject(UILog),
        uiSettingsStorage: TestBed.inject(UISettingsStorage),
        recordings: TestBed.inject(BrewRecordings),
      },
    );
    // The first call loads the plugin, the last one comes after those of the app.
    await App.addListener('pause', () => undefined);
    app.__attachOnDevicePause();
    app.__attachOnDeviceResume();
    await App.addListener('pause', () => undefined);
  }
}
