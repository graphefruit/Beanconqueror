import { TestBed } from '@angular/core/testing';

import { Capacitor } from '@capacitor/core';
import { TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';

import {
  PressureType,
  RefractometerType,
  ScaleType,
  TemperatureType,
} from '../../classes/devices';
import { Logger } from '../../classes/devices/common/logger';
import { BluetoothTypes } from '../../classes/devices/types';
import {
  FakePressure,
  FakeRefractometer,
  FakeScale,
  FakeThermometer,
} from '../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../stores/devices/device-state';
import { UIAnalytics } from '../uiAnalytics';
import { UIHelper } from '../uiHelper';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIToast } from '../uiToast';
import { CoffeeBluetoothDevicesService } from './coffee-bluetooth-devices.service';

const DEVICE_ID = 'FE03A2F4-1B2C-4D5E-8F90-A1B2C3D4E5F6';
const DEVICE_NAME = 'LUNAR-0A1B2C';

interface BleStub {
  startScanWithOptions: jasmine.Spy;
  stopScan: jasmine.Spy;
  connect: jasmine.Spy;
}

describe('CoffeeBluetoothDevicesService logging', () => {
  const globalScope = window as unknown as { ble?: BleStub };
  let service: CoffeeBluetoothDevicesService;
  let logs: string[];
  let subscription: Subscription;

  beforeEach(() => {
    globalScope.ble = {
      startScanWithOptions: jasmine
        .createSpy('startScanWithOptions')
        .and.callFake(
          (
            _services: string[],
            _options: unknown,
            found: (device: unknown) => void,
          ) => found({ id: DEVICE_ID, name: DEVICE_NAME, rssi: -50 }),
        ),
      stopScan: jasmine.createSpy('stopScan'),
      connect: jasmine.createSpy('connect'),
    };
    logs = [];
    subscription = Logger.attachOnLog().subscribe((entry) =>
      logs.push(entry.log),
    );
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        CoffeeBluetoothDevicesService,
        { provide: UISettingsStorage, useValue: { getSettings: () => ({}) } },
        { provide: TranslateService, useValue: { instant: (k: string) => k } },
        { provide: UIToast, useValue: {} },
        { provide: UIHelper, useValue: {} },
        { provide: UIAnalytics, useValue: {} },
      ],
    });
    service = TestBed.inject(CoffeeBluetoothDevicesService);
  });

  afterEach(() => {
    subscription.unsubscribe();
    delete globalScope.ble;
  });

  function expectNoDeviceIdentity() {
    expect(logs.length).toBeGreaterThan(0);
    for (const log of logs) {
      expect(log).not.toContain(DEVICE_ID);
      expect(log).not.toContain(DEVICE_NAME);
    }
  }

  it('logs no id or name of devices found while scanning', () => {
    const found: { id: string; type: string }[] = [];
    const scan = service
      .scanForDevicesAndReport(BluetoothTypes.SCALE)
      .subscribe((device) => found.push(device));
    scan.unsubscribe();

    expect(found).toEqual([
      jasmine.objectContaining({ id: DEVICE_ID, type: ScaleType.LUNAR }),
    ]);
    expectNoDeviceIdentity();
  });

  it('logs no device id when connecting to a saved scale', async () => {
    await service.autoConnectScale(ScaleType.LUNAR, DEVICE_ID, false);

    expect(globalScope.ble.connect).toHaveBeenCalledWith(
      DEVICE_ID,
      jasmine.any(Function),
      jasmine.any(Function),
    );
    expectNoDeviceIdentity();
  });
});

describe('CoffeeBluetoothDevicesService Android permissions', () => {
  const ADMIN = 'android.permission.BLUETOOTH_ADMIN';
  const SCAN = 'android.permission.BLUETOOTH_SCAN';
  const CONNECT = 'android.permission.BLUETOOTH_CONNECT';
  const LOCATION = 'android.permission.ACCESS_FINE_LOCATION';
  const globalScope = window as unknown as { cordova?: unknown };
  let granted: Set<string>;
  let requestPermissions: jasmine.Spy;
  let service: CoffeeBluetoothDevicesService;

  beforeEach(() => {
    granted = new Set();
    requestPermissions = jasmine
      .createSpy('requestPermissions')
      .and.callFake(
        (
          permissions: string[],
          success: (status: { hasPermission: boolean }) => void,
        ) =>
          success({ hasPermission: permissions.every((p) => granted.has(p)) }),
      );
    globalScope.cordova = {
      plugins: {
        permissions: {
          BLUETOOTH_ADMIN: ADMIN,
          BLUETOOTH_SCAN: SCAN,
          BLUETOOTH_CONNECT: CONNECT,
          ACCESS_FINE_LOCATION: LOCATION,
          hasPermission: (
            permission: string,
            success: (status: { hasPermission: boolean }) => void,
          ) => success({ hasPermission: granted.has(permission) }),
          requestPermissions,
        },
      },
    };
    spyOn(Capacitor, 'getPlatform').and.returnValue('android');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        CoffeeBluetoothDevicesService,
        { provide: UISettingsStorage, useValue: { getSettings: () => ({}) } },
        { provide: TranslateService, useValue: { instant: (k: string) => k } },
        { provide: UIToast, useValue: {} },
        { provide: UIHelper, useValue: {} },
        { provide: UIAnalytics, useValue: {} },
      ],
    });
    service = TestBed.inject(CoffeeBluetoothDevicesService);
  });

  afterEach(() => {
    delete globalScope.cordova;
  });

  const cases: { name: string; granted: string[]; allowed: boolean }[] = [
    { name: 'up to Android 11 (admin)', granted: [ADMIN], allowed: true },
    {
      name: 'from Android 12 on (scan and connect)',
      granted: [SCAN, CONNECT],
      allowed: true,
    },
    { name: 'not with scan only', granted: [SCAN], allowed: false },
    { name: 'not with connect only', granted: [CONNECT], allowed: false },
    { name: 'not without any', granted: [], allowed: false },
  ];
  for (const { name, granted: given, allowed } of cases) {
    it(`allows Bluetooth ${name}`, async () => {
      given.forEach((p) => granted.add(p));

      expect(await service.hasBluetoothPermission()).toBe(allowed);
    });
  }

  it('asks for scan and connect and reports the answer', async () => {
    granted.add(SCAN);
    granted.add(CONNECT);

    expect(await service.requestBluetoothPermissions()).toBeTrue();
    expect(requestPermissions.calls.mostRecent().args[0]).toEqual([
      SCAN,
      CONNECT,
    ]);
  });

  it('reports a denied location', async () => {
    expect(await service.hasLocationPermission()).toBeFalse();
    expect(await service.requestLocationPermissions()).toBeFalse();
    expect(requestPermissions.calls.mostRecent().args[0]).toEqual([LOCATION]);
  });
});

describe('CoffeeBluetoothDevicesService devices', () => {
  const globalScope = window as unknown as {
    ble?: {
      connect: jasmine.Spy;
      autoConnect: jasmine.Spy;
      withPromises: { disconnect: jasmine.Spy };
    };
  };
  let service: CoffeeBluetoothDevicesService;
  let state: DeviceState;
  let toast: jasmine.Spy;
  let logs: string[];
  let subscription: Subscription;

  beforeEach(() => {
    globalScope.ble = {
      connect: jasmine.createSpy('connect'),
      autoConnect: jasmine.createSpy('autoConnect'),
      withPromises: {
        disconnect: jasmine.createSpy('disconnect').and.resolveTo(),
      },
    };
    toast = jasmine.createSpy('showInfoToast');
    logs = [];
    subscription = Logger.attachOnLog().subscribe((entry) =>
      logs.push(entry.log),
    );
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        CoffeeBluetoothDevicesService,
        { provide: UISettingsStorage, useValue: { getSettings: () => ({}) } },
        { provide: TranslateService, useValue: { instant: (k: string) => k } },
        { provide: UIToast, useValue: { showInfoToast: toast } },
        { provide: UIHelper, useValue: {} },
        { provide: UIAnalytics, useValue: {} },
      ],
    });
    service = TestBed.inject(CoffeeBluetoothDevicesService);
    state = TestBed.inject(DeviceState);
  });

  afterEach(() => {
    subscription.unsubscribe();
    delete globalScope.ble;
  });

  it('keeps its devices in the device state', () => {
    const scale = new FakeScale();
    const pressure = new FakePressure();
    const thermometer = new FakeThermometer();
    const refractometer = new FakeRefractometer();
    service.scale = scale;
    service.pressureDevice = pressure;
    service.temperatureDevice = thermometer;
    service.refractometerDevice = refractometer;

    expect(state.scale()).toBe(scale);
    expect(state.pressureDevice()).toBe(pressure);
    expect(state.temperatureDevice()).toBe(thermometer);
    expect(state.refractometerDevice()).toBe(refractometer);
    expect(service.getScale()).toBe(scale);

    scale.send(12.3);
    expect(state.weight()?.actual).toBe(12.3);
  });

  it('drops a device it disconnected from the device state', async () => {
    service.scale = new FakeScale();
    service.pressureDevice = new FakePressure();
    service.temperatureDevice = new FakeThermometer();
    service.refractometerDevice = new FakeRefractometer();

    expect(await service.disconnect('scale', false)).toBeTrue();
    expect(
      await service.disconnectPressureDevice('pressure', false),
    ).toBeTrue();
    expect(
      await service.disconnectTemperatureDevice('temperature', false),
    ).toBeTrue();
    expect(
      await service.disconnectRefractometerDevice('refractometer'),
    ).toBeTrue();

    expect(state.scaleConnected()).toBeFalse();
    expect(state.pressureConnected()).toBeFalse();
    expect(state.temperatureConnected()).toBeFalse();
    expect(state.refractometerConnected()).toBeFalse();
    expect(toast).toHaveBeenCalledOnceWith(
      'REFRACTOMETER.DISCONNECTED_SUCCESSFULLY',
    );
  });

  it('reports a disconnect that failed and keeps the device', async () => {
    globalScope.ble.withPromises.disconnect.and.rejectWith('Peripheral busy');
    const scale = new FakeScale();
    service.scale = scale;
    service.pressureDevice = new FakePressure();
    service.temperatureDevice = new FakeThermometer();
    service.refractometerDevice = new FakeRefractometer();

    expect(await service.disconnect('scale')).toBeFalse();
    expect(await service.disconnectPressureDevice('pressure')).toBeFalse();
    expect(
      await service.disconnectTemperatureDevice('temperature'),
    ).toBeFalse();
    expect(
      await service.disconnectRefractometerDevice('refractometer'),
    ).toBeFalse();

    expect(toast.calls.allArgs()).toEqual([
      ['SCALE.DISCONNECT_FAILED'],
      ['PRESSURE.DISCONNECT_FAILED'],
      ['TEMPERATURE.DISCONNECT_FAILED'],
      ['REFRACTOMETER.DISCONNECT_FAILED'],
    ]);
    expect(state.scale()).toBe(scale);
    expect(state.refractometerConnected()).toBeTrue();
    expect(logs.some((log) => log.includes('Peripheral busy'))).toBeTrue();
  });

  it('only logs a failed disconnect it was asked to do quietly', async () => {
    globalScope.ble.withPromises.disconnect.and.rejectWith(
      new Error('Not connected'),
    );
    service.scale = new FakeScale();

    expect(await service.disconnect('scale', false)).toBeFalse();

    expect(toast).not.toHaveBeenCalled();
    expect(logs.some((log) => log.includes('Not connected'))).toBeTrue();
  });

  it('reports a connection that could not be started, so no caller waits forever', async () => {
    globalScope.ble.connect.and.throwError('Bluetooth is off');
    globalScope.ble.autoConnect.and.throwError('Bluetooth is off');
    const failed = jasmine.createSpy('errorCallback');
    const connected = jasmine.createSpy('successCallback');

    await service.autoConnectScale(
      ScaleType.LUNAR,
      DEVICE_ID,
      false,
      connected,
      failed,
    );
    await service.autoConnectPressureDevice(
      PressureType.POPSICLE,
      DEVICE_ID,
      false,
      connected,
      failed,
    );
    await service.autoConnectTemperatureDevice(
      TemperatureType.ETI,
      DEVICE_ID,
      false,
      connected,
      failed,
    );
    await service.autoConnectRefractometerDevice(
      RefractometerType.R2,
      DEVICE_ID,
      false,
      connected,
      failed,
    );

    expect(failed).toHaveBeenCalledTimes(4);
    expect(connected).not.toHaveBeenCalled();
    expect(
      logs.filter((log) =>
        log.includes('could not be started: Bluetooth is off'),
      ).length,
    ).toBe(4);
  });
});
