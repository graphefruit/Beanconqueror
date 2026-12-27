import { TestBed } from '@angular/core/testing';

import { Capacitor } from '@capacitor/core';
import { TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';

import {
  PressureType,
  RefractometerType,
  SCALE_TIMER_COMMAND,
  ScaleType,
  TemperatureType,
} from '../../classes/devices';
import { weightFrame } from '../../classes/devices/acaia/__tests__/acaia-test-kit';
import {
  TimerAction,
  timerCommand,
} from '../../classes/devices/acaia/open-protocol';
import { Logger } from '../../classes/devices/common/logger';
import { BluetoothTypes } from '../../classes/devices/types';
import {
  FakePressure,
  FakeRefractometer,
  FakeScale,
  FakeThermometer,
} from '../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../stores/devices/device-state';
import {
  advance,
  discardPendingTimers,
  drainMicrotasks,
  withMockClock,
} from '../../test-utils/fake-clock';
import { UIAnalytics } from '../uiAnalytics';
import { UIHelper } from '../uiHelper';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIToast } from '../uiToast';
import {
  BluetoothScanDisplacedError,
  CoffeeBluetoothDevicesService,
  CoffeeBluetoothServiceEvent,
} from './coffee-bluetooth-devices.service';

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
    expect(state.refractometerDevice()).toBeNull();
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
    expect(state.refractometerDevice()).not.toBeNull();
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

describe('CoffeeBluetoothDevicesService next to other callers', () => {
  const OLD_ID = 'AA:BB:CC:DD:EE:01';
  const NEW_ID = 'AA:BB:CC:DD:EE:02';
  type Found = (device: { id: string; name?: string }) => void;
  interface Callbacks {
    connected: (data: object) => void;
    lost: () => void;
  }
  const globalScope = window as unknown as {
    ble?: {
      startScanWithOptions: jasmine.Spy;
      connect: jasmine.Spy;
      autoConnect: jasmine.Spy;
      withPromises: {
        stopScan: jasmine.Spy;
        disconnect: jasmine.Spy;
        isEnabled: jasmine.Spy;
      };
    };
  };
  let service: CoffeeBluetoothDevicesService;
  let settings: Record<string, unknown>;
  let scans: Found[];
  let connections: Map<string, Callbacks>;
  let events: CoffeeBluetoothServiceEvent[];
  let logs: string[];
  let subscriptions: Subscription;

  beforeEach(() => {
    scans = [];
    connections = new Map();
    const connect = (
      id: string,
      connected: (data: object) => void,
      lost: () => void,
    ) => connections.set(id, { connected, lost });
    globalScope.ble = {
      startScanWithOptions: jasmine
        .createSpy('startScanWithOptions')
        .and.callFake((_services: string[], _options: unknown, found: Found) =>
          scans.push(found),
        ),
      connect: jasmine.createSpy('connect').and.callFake(connect),
      autoConnect: jasmine.createSpy('autoConnect').and.callFake(connect),
      withPromises: {
        stopScan: jasmine.createSpy('stopScan').and.resolveTo(),
        disconnect: jasmine.createSpy('disconnect').and.resolveTo(),
        isEnabled: jasmine.createSpy('isEnabled').and.resolveTo(),
      },
    };
    settings = {};
    events = [];
    logs = [];
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        CoffeeBluetoothDevicesService,
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => settings },
        },
        { provide: TranslateService, useValue: { instant: (k: string) => k } },
        { provide: UIToast, useValue: { showInfoToast: () => undefined } },
        { provide: UIHelper, useValue: { isActualAppStateActive: () => true } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
      ],
    });
    service = TestBed.inject(CoffeeBluetoothDevicesService);
    subscriptions = service.attachOnEvent().subscribe((e) => events.push(e));
    subscriptions.add(
      Logger.attachOnLog().subscribe((entry) => logs.push(entry.log)),
    );
  });

  afterEach(() => {
    subscriptions.unsubscribe();
    delete globalScope.ble;
  });

  describe('scan', () => {
    it('reports a search as displaced when another caller stops the scan', () => {
      const error = jasmine.createSpy('error');
      const complete = jasmine.createSpy('complete');
      service
        .scanForDevicesAndReport(BluetoothTypes.SCALE)
        .subscribe({ error, complete });

      void service.stopScanning();

      expect(error).toHaveBeenCalledOnceWith(
        jasmine.any(BluetoothScanDisplacedError),
      );
      expect(complete).not.toHaveBeenCalled();
    });

    it('reports a search as displaced when another caller starts a scan', () => {
      const error = jasmine.createSpy('error');
      service
        .scanForDevicesAndReport(BluetoothTypes.SCALE)
        .subscribe({ error });

      service.scanAllBluetoothDevicesAndPassBack(
        () => undefined,
        () => undefined,
      );

      expect(error).toHaveBeenCalledOnceWith(
        jasmine.any(BluetoothScanDisplacedError),
      );
    });

    it('stops the native scan when a search that still owns it is unsubscribed', () => {
      const error = jasmine.createSpy('error');
      service
        .scanForDevicesAndReport(BluetoothTypes.SCALE)
        .subscribe({ error })
        .unsubscribe();

      expect(globalScope.ble.withPromises.stopScan).toHaveBeenCalledTimes(1);

      void service.stopScanning();

      expect(error).not.toHaveBeenCalled();
    });

    it(
      'leaves the start scan running when a displaced search is unsubscribed',
      withMockClock(async () => {
        const search = service
          .scanForDevicesAndReport(BluetoothTypes.SCALE)
          .subscribe({ error: () => undefined });
        let found: boolean | undefined;
        void service
          .findDeviceWithDirectIds([OLD_ID], 8000)
          .then((result) => (found = result));
        await advance(1000);

        search.unsubscribe();
        scans[scans.length - 1]({ id: OLD_ID.toLowerCase() });
        await drainMicrotasks();

        expect(found).toBeTrue();
        expect(globalScope.ble.withPromises.stopScan).toHaveBeenCalledTimes(1);
        await advance(8000);
      }),
    );

    it(
      'leaves the native scan of another caller running when a displaced scan times out',
      withMockClock(async () => {
        const finished = jasmine.createSpy('finished');
        service.scanAllBluetoothDevicesAndPassBack(
          () => undefined,
          finished,
          5000,
        );
        service.scanAllBluetoothDevicesAndPassBack(
          () => undefined,
          () => undefined,
          60_000,
        );

        await advance(5000);

        expect(finished).toHaveBeenCalledTimes(1);
        expect(globalScope.ble.withPromises.stopScan).not.toHaveBeenCalled();
        await advance(55_000);
      }),
    );

    it(
      'leaves the timer of another scan running when it finds its device',
      withMockClock(async () => {
        let found: boolean | undefined;
        void service
          .findDeviceWithDirectId(OLD_ID, 15_000)
          .then((result) => (found = result));
        await advance(1000);
        const finished = jasmine.createSpy('finished');
        service.scanAllBluetoothDevicesAndPassBack(
          () => undefined,
          finished,
          10_000,
        );

        scans[0]({ id: OLD_ID.toLowerCase() });
        await drainMicrotasks();
        await advance(10_000);

        expect(found).toBeTrue();
        expect(finished).toHaveBeenCalledTimes(1);
        expect(globalScope.ble.withPromises.stopScan).toHaveBeenCalledTimes(1);
      }),
    );

    it(
      'stops its own scan once it found the device',
      withMockClock(async () => {
        let found: boolean | undefined;
        void service
          .findDeviceWithDirectIds([OLD_ID, NEW_ID], 8000)
          .then((result) => (found = result));
        await advance(1000);

        scans[0]({ id: OLD_ID });
        scans[0]({ id: NEW_ID });
        await drainMicrotasks();

        expect(found).toBeTrue();
        expect(globalScope.ble.withPromises.stopScan).toHaveBeenCalledTimes(1);
        await advance(8000);
        expect(globalScope.ble.withPromises.stopScan).toHaveBeenCalledTimes(1);
      }),
    );

    it('stops its own scan once it found a thermometer', async () => {
      const thermometers = service.scanTemperatureDevices();
      scans[0]({ id: OLD_ID, name: 'Not a thermometer' });
      const device = { id: NEW_ID, name: 'ThermaQ Blue' };
      scans[0](device);

      expect(await thermometers).toEqual([device]);
      expect(globalScope.ble.withPromises.stopScan).toHaveBeenCalledTimes(1);
    });
  });

  describe('picked device', () => {
    it(
      'disconnects and reports a timeout when connecting takes too long',
      withMockClock(async () => {
        let result: string | undefined;
        void service
          .connectPickedDevice(BluetoothTypes.SCALE, ScaleType.LUNAR, NEW_ID)
          .then((r) => (result = r));

        await advance(29_999);
        expect(result).toBeUndefined();
        expect(globalScope.ble.withPromises.disconnect).not.toHaveBeenCalled();

        await advance(1);
        expect(result).toBe('timeout');
        expect(
          globalScope.ble.withPromises.disconnect,
        ).toHaveBeenCalledOnceWith(NEW_ID);
      }),
    );

    it(
      'reports the first answer of each kind and keeps the timer from firing',
      withMockClock(async () => {
        service.scale = new FakeScale(NEW_ID);
        const scale = service.connectPickedDevice(
          BluetoothTypes.SCALE,
          ScaleType.LUNAR,
          NEW_ID,
        );
        await drainMicrotasks();
        connections.get(NEW_ID).connected({ id: NEW_ID });
        expect(await scale).toBe('connected');

        const kinds = [
          [BluetoothTypes.PRESSURE, PressureType.POPSICLE],
          [BluetoothTypes.TEMPERATURE, TemperatureType.ETI],
          [BluetoothTypes.TDS, RefractometerType.R2],
        ] as const;
        for (const [kind, type] of kinds) {
          const failed = service.connectPickedDevice(kind, type, OLD_ID);
          await drainMicrotasks();
          connections.get(OLD_ID).lost();
          expect(await failed).toBe('failed');
        }

        await advance(30_000);
        expect(globalScope.ble.withPromises.disconnect).not.toHaveBeenCalled();
      }),
    );
  });

  describe('a scale that connects but that its driver cannot use', () => {
    // An Acaia scale without any characteristic the driver knows: the
    // driver throws while the service builds it.
    const unusable = { id: NEW_ID, name: 'ACAIA-0A1B2C', characteristics: [] };

    it('reports the failure right away and drops the link', async () => {
      // Arrange
      const connected = jasmine.createSpy('successCallback');
      const failed = jasmine.createSpy('errorCallback');
      await service.autoConnectScale(
        ScaleType.LUNAR,
        NEW_ID,
        false,
        connected,
        failed,
      );

      // Act
      connections.get(NEW_ID).connected(unusable);
      await drainMicrotasks();

      // Assert
      expect(failed).toHaveBeenCalledTimes(1);
      expect(connected).not.toHaveBeenCalled();
      expect(globalScope.ble.withPromises.disconnect).toHaveBeenCalledOnceWith(
        NEW_ID,
      );
      expect(service.getScale()).toBeNull();
      expect(events).toEqual([CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE]);
      expect(
        logs.some((log) => log.includes('connected but is not supported')),
      ).toBeTrue();
    });

    it('drops the scale it had before, as after a reconnect', async () => {
      // Arrange
      const before = new FakeScale(NEW_ID);
      const disconnectTriggered = spyOn(before, 'disconnectTriggered');
      service.scale = before;
      await service.autoConnectScale(ScaleType.LUNAR, NEW_ID);

      // Act
      connections.get(NEW_ID).connected(unusable);
      await drainMicrotasks();

      // Assert
      expect(disconnectTriggered).toHaveBeenCalledTimes(1);
      expect(service.getScale()).toBeNull();
    });

    it(
      'neither reports again nor reconnects when the dropped link disconnects',
      withMockClock(async () => {
        // Arrange
        settings = { scale_id: NEW_ID };
        const failed = jasmine.createSpy('errorCallback');
        await service.autoConnectScale(
          ScaleType.LUNAR,
          NEW_ID,
          false,
          () => undefined,
          failed,
        );
        connections.get(NEW_ID).connected(unusable);
        await drainMicrotasks();

        // Act
        connections.get(NEW_ID).lost();
        await advance(10_000);

        // Assert
        expect(failed).toHaveBeenCalledTimes(1);
        expect(globalScope.ble.connect).toHaveBeenCalledTimes(1);
        expect(events).toEqual([
          CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE,
        ]);
      }),
    );

    it(
      'lets a picked scale fail at once instead of after the timeout',
      withMockClock(async () => {
        // Arrange
        let result: string | undefined;
        void service
          .connectPickedDevice(BluetoothTypes.SCALE, ScaleType.LUNAR, NEW_ID)
          .then((r) => (result = r));
        await drainMicrotasks();

        // Act
        connections.get(NEW_ID).connected(unusable);
        await drainMicrotasks();

        // Assert
        expect(result).toBe('failed');
        await advance(30_000);
        expect(
          globalScope.ble.withPromises.disconnect,
        ).toHaveBeenCalledOnceWith(NEW_ID);
      }),
    );
  });

  describe('a saved scale type that no driver knows', () => {
    it('neither throws nor watches for stalls when it replaces a scale', async () => {
      // Arrange: a scale is in use, and the saved type makes no driver.
      service.scale = new FakeScale(OLD_ID);
      const connected = jasmine.createSpy('successCallback');
      const failed = jasmine.createSpy('errorCallback');
      await service.autoConnectScale(
        'NOT_A_SCALE_TYPE' as ScaleType,
        NEW_ID,
        false,
        connected,
        failed,
      );

      // Act
      const connect = () =>
        connections.get(NEW_ID).connected({ id: NEW_ID, characteristics: [] });

      // Assert
      expect(connect).not.toThrow();
      await drainMicrotasks();
      expect(connected).toHaveBeenCalledTimes(1);
      expect(failed).not.toHaveBeenCalled();
      expect(service.getScale()).toBeNull();
    });
  });

  describe('a scale connected without a name', () => {
    // An Acaia scale whose advertised name the plugin did not report.
    const unnamed = {
      id: NEW_ID,
      characteristics: [
        {
          service: '00001820-0000-1000-8000-00805f9b34fb',
          characteristic: '00002a80-0000-1000-8000-00805f9b34fb',
          properties: ['Notify', 'WriteWithoutResponse'],
        },
      ],
    };
    const written = () =>
      (
        globalScope.ble as unknown as { writeWithoutResponse: jasmine.Spy }
      ).writeWithoutResponse.calls
        .all()
        .map((call) => Array.from(new Uint8Array(call.args[3] as ArrayBuffer)));

    beforeEach(() => {
      Object.assign(globalScope.ble, {
        startNotification: jasmine.createSpy('startNotification'),
        writeWithoutResponse: jasmine.createSpy('writeWithoutResponse'),
      });
    });

    /**
     * Sends the driver a valid frame, then asks it to start the timer: the
     * fallback rules for a scale without a name write the start.
     */
    async function startTimer() {
      const onData = (
        globalScope.ble as unknown as { startNotification: jasmine.Spy }
      ).startNotification.calls.mostRecent().args[3] as (
        data: ArrayBuffer,
      ) => void;
      onData(weightFrame(0).slice().buffer);
      await advance(200);
      await service.getScale().setTimer(SCALE_TIMER_COMMAND.START);
      await advance(300);
    }
    const timerStart = Array.from(timerCommand(TimerAction.START, 0));

    async function connectUnnamed(savedName: string) {
      settings = {
        scale_id: NEW_ID,
        known_bluetooth_devices: [
          {
            kind: BluetoothTypes.SCALE,
            type: ScaleType.LUNAR,
            id: NEW_ID.toLowerCase(),
            name: savedName,
            label: '',
            last_connected: 0,
            platform: 'ios',
          },
        ],
      };
      spyOn(Capacitor, 'getPlatform').and.returnValue('ios');
      await service.autoConnectScale(ScaleType.LUNAR, NEW_ID);
      connections.get(NEW_ID).connected(unnamed);
      await advance(0);
    }

    it(
      'gets the name saved with the known scale, so its driver uses that model',
      withMockClock(async () => {
        // Act
        await connectUnnamed('UMBRA-1A2B');
        await startTimer();

        // Assert: an Umbra has no timer; without a name it would get the start.
        expect(service.getScale().device_name).toBe('UMBRA-1A2B');
        expect(written()).not.toContain(timerStart);
        service.getScale().disconnectTriggered();
        discardPendingTimers();
      }),
    );

    it(
      'stays without a name when none was saved',
      withMockClock(async () => {
        // Act
        await connectUnnamed('');
        await startTimer();

        // Assert: the fallback rules, which have a timer.
        expect(service.getScale().device_name).toBeUndefined();
        expect(written()).toContain(timerStart);
        service.getScale().disconnectTriggered();
        discardPendingTimers();
      }),
    );
  });

  describe('a scale that stops sending', () => {
    // A Pyxis with an ST BLE module, which the Acaia driver can use.
    const pyxis = {
      id: NEW_ID,
      name: 'ACAIAS-P 0A1B2C',
      characteristics: [
        {
          service: '0000fe40-cc7a-482a-984a-7f2ed5b3e58f',
          characteristic: '0000fe42-8e22-4541-9d4c-21edae82ed19',
          properties: ['Notify'],
        },
        {
          service: '0000fe40-cc7a-482a-984a-7f2ed5b3e58f',
          characteristic: '0000fe41-8e22-4541-9d4c-21edae82ed19',
          properties: ['WriteWithoutResponse'],
        },
      ],
    };
    let failed: jasmine.Spy;

    beforeEach(() => {
      // The Acaia driver subscribes and writes once it is built.
      Object.assign(globalScope.ble, {
        startNotification: jasmine.createSpy('startNotification'),
        write: jasmine.createSpy('write'),
        writeWithoutResponse: jasmine.createSpy('writeWithoutResponse'),
      });
      settings = { scale_id: NEW_ID };
      failed = jasmine.createSpy('errorCallback');
    });

    async function connectPyxis() {
      await service.autoConnectScale(
        ScaleType.LUNAR,
        NEW_ID,
        false,
        () => undefined,
        failed,
      );
      const callbacks = connections.get(NEW_ID);
      callbacks.connected(pyxis);
      await advance(200);
      return { scale: service.getScale(), callbacks };
    }

    /** Ends a spec: drops the scale the service holds and its timers. */
    function dropScale() {
      service.getScale()?.disconnectTriggered();
      discardPendingTimers();
    }

    it(
      'drops the link and connects again right away',
      withMockClock(async () => {
        // Arrange
        const { scale } = await connectPyxis();

        // Act
        scale.connectionStalled.emit();
        await advance(0);

        // Assert
        expect(
          globalScope.ble.withPromises.disconnect,
        ).toHaveBeenCalledOnceWith(NEW_ID);
        expect(service.getScale()).toBeNull();
        expect(failed).toHaveBeenCalledTimes(1);
        expect(events).toEqual([
          CoffeeBluetoothServiceEvent.CONNECTED_SCALE,
          CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE,
        ]);
        await advance(2_000);
        expect(globalScope.ble.connect).toHaveBeenCalledTimes(2);
        dropScale();
      }),
    );

    it(
      'stops the scale it replaces when the link reports connected again, without a Bluetooth call of the old scale',
      withMockClock(async () => {
        // Arrange: a second connect callback, with no disconnect reported between.
        const { scale: before, callbacks } = await connectPyxis();
        const release = spyOn(before, 'release').and.callThrough();
        const disconnectTriggered = spyOn(before, 'disconnectTriggered');

        // Act
        callbacks.connected(pyxis);
        await advance(200);

        // Assert
        expect(release).toHaveBeenCalledTimes(1);
        expect(disconnectTriggered).not.toHaveBeenCalled();
        expect(service.getScale()).not.toBe(before);
        dropScale();
      }),
    );

    it(
      'drops the scale in use when reconnectScale drops its link, so its stall cannot end the new connect',
      withMockClock(async () => {
        // Arrange
        await connectPyxis();

        // Act: the new connect still looks for the scale when the old scale
        // would stall.
        await service.reconnectScale(ScaleType.LUNAR, NEW_ID);
        await advance(10_000);

        // Assert: the link was dropped once, by reconnectScale only.
        expect(
          globalScope.ble.withPromises.disconnect,
        ).toHaveBeenCalledOnceWith(NEW_ID);
        expect(service.getScale()).toBeNull();
        expect(events).toEqual([
          CoffeeBluetoothServiceEvent.CONNECTED_SCALE,
          CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE,
        ]);
        dropScale();
      }),
    );

    it(
      'reconnects once when the link also reports its disconnect',
      withMockClock(async () => {
        // Arrange
        const { scale, callbacks } = await connectPyxis();

        // Act
        scale.connectionStalled.emit();
        callbacks.lost();
        await advance(10_000);

        // Assert
        expect(failed).toHaveBeenCalledTimes(1);
        expect(globalScope.ble.connect).toHaveBeenCalledTimes(2);
        dropScale();
      }),
    );

    it(
      'handles a stall reported twice once',
      withMockClock(async () => {
        // Arrange
        const { scale } = await connectPyxis();

        // Act
        scale.connectionStalled.emit();
        scale.connectionStalled.emit();
        await advance(10_000);

        // Assert
        expect(globalScope.ble.withPromises.disconnect).toHaveBeenCalledTimes(
          1,
        );
        expect(globalScope.ble.connect).toHaveBeenCalledTimes(2);
        dropScale();
      }),
    );

    it(
      'watches a scale once when its connect callback comes again',
      withMockClock(async () => {
        // Arrange: the second callback carries no characteristics, so the
        // service keeps the scale it built.
        const { scale, callbacks } = await connectPyxis();
        callbacks.connected({ id: NEW_ID });

        // Act
        scale.connectionStalled.emit();
        await advance(10_000);

        // Assert
        expect(globalScope.ble.withPromises.disconnect).toHaveBeenCalledTimes(
          1,
        );
        expect(globalScope.ble.connect).toHaveBeenCalledTimes(2);
        dropScale();
      }),
    );

    it(
      'ignores a stall of a scale that another device replaced',
      withMockClock(async () => {
        // Arrange
        const { scale } = await connectPyxis();
        scale.disconnectTriggered();
        const current = new FakeScale(OLD_ID);
        service.scale = current;

        // Act
        scale.connectionStalled.emit();
        await advance(10_000);

        // Assert
        expect(globalScope.ble.withPromises.disconnect).not.toHaveBeenCalled();
        expect(service.getScale()).toBe(current);
        expect(globalScope.ble.connect).toHaveBeenCalledTimes(1);
        discardPendingTimers();
      }),
    );

    it(
      'with "stay connected" off, drops the link and the scale in the background and connects again on resume',
      withMockClock(async () => {
        // Arrange
        settings = { scale_id: NEW_ID, bluetooth_scale_stay_connected: false };
        const app = TestBed.inject(UIHelper);
        const active = spyOn(app, 'isActualAppStateActive').and.returnValue(
          false,
        );
        const { scale } = await connectPyxis();

        // Act: the scale stalls while the app is in the background.
        scale.connectionStalled.emit();
        await advance(10_000);

        // Assert: the link and the scale are dropped and reported, nothing
        // reconnects in the background.
        expect(
          globalScope.ble.withPromises.disconnect,
        ).toHaveBeenCalledOnceWith(NEW_ID);
        expect(service.getScale()).toBeNull();
        expect(events).toEqual([
          CoffeeBluetoothServiceEvent.CONNECTED_SCALE,
          CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE,
        ]);
        expect(globalScope.ble.connect).toHaveBeenCalledTimes(1);
        expect(failed).not.toHaveBeenCalled();

        // Act: the app resumes and connects the saved scale, as
        // AppComponent does on resume with "stay connected" off.
        active.and.returnValue(true);
        const resumed = jasmine.createSpy('successCallback');
        await service.autoConnectScale(ScaleType.LUNAR, NEW_ID, false, resumed);
        connections.get(NEW_ID).connected(pyxis);
        await advance(200);

        // Assert: a new scale is in use, and its stalls are watched too.
        const again = service.getScale();
        expect(resumed).toHaveBeenCalledTimes(1);
        expect(again).not.toBeNull();
        expect(again).not.toBe(scale);
        expect(events).toEqual([
          CoffeeBluetoothServiceEvent.CONNECTED_SCALE,
          CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE,
          CoffeeBluetoothServiceEvent.CONNECTED_SCALE,
        ]);
        again.connectionStalled.emit();
        await advance(0);
        expect(globalScope.ble.withPromises.disconnect).toHaveBeenCalledTimes(
          2,
        );
        await advance(10_000);
        dropScale();
      }),
    );
    describe('on Android', () => {
      const ble = () =>
        globalScope.ble as unknown as {
          connect: jasmine.Spy;
          startScanWithOptions: jasmine.Spy;
          startNotification: jasmine.Spy;
          withPromises: { disconnect: jasmine.Spy };
        };

      beforeEach(() => {
        spyOn(Capacitor, 'getPlatform').and.returnValue('android');
        Object.assign(globalScope.ble, {
          requestMtu: jasmine
            .createSpy('requestMtu')
            .and.callFake(
              (_id: string, mtu: number, ok: (mtu: number) => void) => ok(mtu),
            ),
        });
      });

      /** Sends one valid frame on the notifications the scale started last. */
      function sendFrame() {
        const onData = ble().startNotification.calls.mostRecent().args[3] as (
          data: ArrayBuffer,
        ) => void;
        onData(weightFrame(0).slice().buffer);
      }

      it(
        'connects nothing by id when the scale is forgotten during the 400 ms pause',
        withMockClock(async () => {
          // Arrange: a stalled scale, in the pause before it connects by id.
          const { scale } = await connectPyxis();
          scale.connectionStalled.emit({ receivedData: true });
          await advance(200);

          // Act: the scale is forgotten, then the pause ends. Only a connect
          // made after the stall is linked.
          connections.delete(NEW_ID);
          settings = {};
          await advance(300);
          const connectsAfterForget = ble().connect.calls.count();
          connections.get(NEW_ID)?.connected(pyxis);
          await advance(200);

          // Assert: no connect by id, and no scale in use.
          expect(connectsAfterForget).withContext('ble.connect calls').toBe(1);
          expect(service.getScale()).withContext('scale in use').toBeNull();
          dropScale();
        }),
      );

      it(
        'connects nothing by id when the scale is switched during the 400 ms pause',
        withMockClock(async () => {
          // Arrange: a stalled scale, in the pause before it connects by id.
          const { scale } = await connectPyxis();
          scale.connectionStalled.emit({ receivedData: true });
          await advance(200);

          // Act: another scale is saved, then the pause ends.
          settings = { scale_id: OLD_ID };
          await advance(300);

          // Assert: the stalled scale is not connected by id.
          expect(ble().connect.calls.count())
            .withContext('ble.connect calls')
            .toBe(1);
          dropScale();
        }),
      );

      it(
        'connects again by id 400 ms after a stall, without a scan',
        withMockClock(async () => {
          // Arrange
          const { scale } = await connectPyxis();

          // Act
          scale.connectionStalled.emit({ receivedData: true });
          await advance(399);

          // Assert
          expect(ble().withPromises.disconnect).toHaveBeenCalledOnceWith(
            NEW_ID,
          );
          expect(ble().connect).toHaveBeenCalledTimes(1);
          await advance(1);
          expect(ble().connect).toHaveBeenCalledTimes(2);
          expect(ble().connect.calls.mostRecent().args[0]).toBe(NEW_ID);
          expect(ble().startScanWithOptions).not.toHaveBeenCalled();
          dropScale();
        }),
      );

      it(
        'keeps the scale it connected directly, and starts no scan after it',
        withMockClock(async () => {
          // Arrange
          const { scale } = await connectPyxis();
          scale.connectionStalled.emit({ receivedData: true });
          await advance(400);

          // Act
          connections.get(NEW_ID).connected(pyxis);
          for (let at = 0; at < 8_000; at += 500) {
            sendFrame();
            await advance(500);
          }

          // Assert
          const again = service.getScale();
          expect(again).not.toBeNull();
          expect(again).not.toBe(scale);
          expect(ble().connect).toHaveBeenCalledTimes(2);
          expect(ble().withPromises.disconnect).toHaveBeenCalledTimes(1);
          expect(ble().startScanWithOptions).not.toHaveBeenCalled();
          expect(failed).toHaveBeenCalledTimes(1);
          expect(events).toEqual([
            CoffeeBluetoothServiceEvent.CONNECTED_SCALE,
            CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE,
            CoffeeBluetoothServiceEvent.CONNECTED_SCALE,
          ]);
          dropScale();
        }),
      );

      it(
        'scans and connects when the direct connect gives no answer within 5 s, and ignores its late answer',
        withMockClock(async () => {
          // Arrange
          const { scale } = await connectPyxis();
          scale.connectionStalled.emit({ receivedData: true });
          await advance(400);
          const direct = connections.get(NEW_ID);

          // Act & Assert: the direct connect is given up after 5 s.
          await advance(4_999);
          expect(ble().withPromises.disconnect).toHaveBeenCalledTimes(1);
          await advance(1);
          expect(ble().withPromises.disconnect).toHaveBeenCalledTimes(2);

          // Act & Assert: its late answers make no scale and no second reconnect.
          direct.lost();
          direct.connected(pyxis);
          await advance(0);
          expect(service.getScale()).toBeNull();
          expect(ble().withPromises.disconnect).toHaveBeenCalledTimes(3);

          // Act & Assert: the scan-based reconnect connects the scale.
          await advance(20_000);
          expect(ble().startScanWithOptions).toHaveBeenCalled();
          expect(ble().connect).toHaveBeenCalledTimes(3);
          connections.get(NEW_ID).connected(pyxis);
          await advance(200);
          const again = service.getScale();
          expect(again).not.toBeNull();
          expect(events).toEqual([
            CoffeeBluetoothServiceEvent.CONNECTED_SCALE,
            CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE,
            CoffeeBluetoothServiceEvent.CONNECTED_SCALE,
          ]);

          // Act & Assert: its stalls are watched once.
          again.connectionStalled.emit({ receivedData: true });
          await advance(0);
          expect(ble().withPromises.disconnect).toHaveBeenCalledTimes(4);
          dropScale();
        }),
      );

      it(
        'scans and connects when the direct connect fails',
        withMockClock(async () => {
          // Arrange
          const { scale } = await connectPyxis();
          scale.connectionStalled.emit({ receivedData: true });
          await advance(400);

          // Act
          connections.get(NEW_ID).lost();
          await advance(0);

          // Assert
          expect(ble().withPromises.disconnect).toHaveBeenCalledTimes(2);
          await advance(20_000);
          expect(ble().startScanWithOptions).toHaveBeenCalled();
          expect(ble().connect).toHaveBeenCalledTimes(3);
          expect(failed).toHaveBeenCalledTimes(1);
          dropScale();
        }),
      );

      it(
        'still scans before it reconnects a scale whose link dropped',
        withMockClock(async () => {
          // Arrange
          const { callbacks } = await connectPyxis();

          // Act
          callbacks.lost();
          await advance(400);

          // Assert
          expect(ble().connect).toHaveBeenCalledTimes(1);
          await advance(20_000);
          expect(ble().startScanWithOptions).toHaveBeenCalled();
          expect(ble().connect).toHaveBeenCalledTimes(2);
          dropScale();
        }),
      );

      it(
        'stops reconnecting after three stalls in a row without one valid frame',
        withMockClock(async () => {
          // Arrange
          await connectPyxis();

          // Act: the scale never sends a valid frame, and the driver reports it.
          for (let stall = 1; stall <= 2; stall++) {
            await advance(5_500);
            expect(ble().connect)
              .withContext(`reconnected after stall ${stall}`)
              .toHaveBeenCalledTimes(stall + 1);
            connections.get(NEW_ID).connected(pyxis);
            await advance(0);
          }
          await advance(30_000);

          // Assert
          expect(ble().connect).toHaveBeenCalledTimes(3);
          expect(service.getScale()).toBeNull();
          expect(events[events.length - 1]).toBe(
            CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE,
          );

          // Act: the app connects the scale again (the user, or on resume).
          await service.autoConnectScale(ScaleType.LUNAR, NEW_ID);
          connections.get(NEW_ID).connected(pyxis);
          await advance(5_500);

          // Assert: counted from zero again.
          expect(ble().connect).toHaveBeenCalledTimes(5);
          dropScale();
        }),
      );

      it(
        'reconnects every time a scale whose driver does not tell about its data stalls',
        withMockClock(async () => {
          // Arrange
          const { scale } = await connectPyxis();
          let current = scale;

          // Act & Assert
          for (let stall = 1; stall <= 4; stall++) {
            current.connectionStalled.emit();
            await advance(400);
            expect(ble().connect)
              .withContext(`reconnected after stall ${stall}`)
              .toHaveBeenCalledTimes(stall + 1);
            connections.get(NEW_ID).connected(pyxis);
            await advance(0);
            current = service.getScale();
          }
          dropScale();
        }),
      );

      it(
        'reconnects every time a scale that had sent valid frames stalls',
        withMockClock(async () => {
          // Arrange
          await connectPyxis();
          const sentFrames = [false, false, true, false, false, true];

          // Act & Assert
          for (const [index, sends] of sentFrames.entries()) {
            if (sends) {
              sendFrame();
            }
            await advance(5_500);
            expect(ble().connect)
              .withContext(`reconnected after stall ${index + 1}`)
              .toHaveBeenCalledTimes(index + 2);
            connections.get(NEW_ID).connected(pyxis);
            await advance(0);
          }
          dropScale();
        }),
      );

      /** Sends a valid frame every 500 ms for `ms`, as a healthy scale does. */
      async function sendFramesFor(ms: number) {
        for (let at = 0; at < ms; at += 500) {
          sendFrame();
          await advance(500);
        }
      }

      /** A connect of the saved scale from outside the reconnects: on resume, or the user's. */
      async function connectFromOutside() {
        await service.autoConnectScale(
          ScaleType.LUNAR,
          NEW_ID,
          false,
          () => undefined,
          failed,
        );
        connections.get(NEW_ID).connected(pyxis);
      }

      it(
        'leaves a connect from outside alone that comes while it connects by id',
        withMockClock(async () => {
          // Arrange: the direct connect is pending.
          const { scale } = await connectPyxis();
          scale.connectionStalled.emit({ receivedData: true });
          await advance(400);
          expect(ble().connect).toHaveBeenCalledTimes(2);

          // Act: a connect from outside replaces the native connect callback,
          // so the direct connect never hears back.
          await connectFromOutside();
          const live = service.getScale();
          await sendFramesFor(20_000);

          // Assert: the outside link is neither dropped nor joined by a scan.
          expect(ble().withPromises.disconnect).toHaveBeenCalledTimes(1);
          expect(ble().startScanWithOptions).not.toHaveBeenCalled();
          expect(ble().connect).toHaveBeenCalledTimes(3);
          expect(service.getScale()).toBe(live);
          dropScale();
        }),
      );

      it(
        'connects nothing by id when a connect from outside comes during its pause',
        withMockClock(async () => {
          // Arrange
          const { scale } = await connectPyxis();
          scale.connectionStalled.emit({ receivedData: true });
          await advance(200);

          // Act
          await connectFromOutside();
          const live = service.getScale();
          await sendFramesFor(20_000);

          // Assert
          expect(ble().connect).toHaveBeenCalledTimes(2);
          expect(ble().withPromises.disconnect).toHaveBeenCalledTimes(1);
          expect(ble().startScanWithOptions).not.toHaveBeenCalled();
          expect(service.getScale()).toBe(live);
          dropScale();
        }),
      );

      it(
        'drops its scan-based reconnect when a connect from outside comes while it waits',
        withMockClock(async () => {
          // Arrange: the link dropped, the reconnect scans and waits.
          const { callbacks } = await connectPyxis();
          callbacks.lost();
          await advance(400);

          // Act
          await connectFromOutside();
          const live = service.getScale();
          await sendFramesFor(20_000);

          // Assert
          expect(ble().connect).toHaveBeenCalledTimes(2);
          expect(service.getScale()).toBe(live);
          dropScale();
        }),
      );

      it(
        'leaves a connect from outside alone that comes while it drops the stalled link',
        withMockClock(async () => {
          // Arrange: ble.disconnect of the stalled link has not answered yet.
          const { scale } = await connectPyxis();
          let disconnected: () => void = () => undefined;
          ble().withPromises.disconnect.and.callFake(
            () => new Promise<void>((resolve) => (disconnected = resolve)),
          );
          scale.connectionStalled.emit({ receivedData: true });
          await advance(0);

          // Act
          await service.autoConnectScale(ScaleType.LUNAR, NEW_ID, false);
          disconnected();
          await advance(20_000);

          // Assert: no connect by id, no scan after the outside connect.
          expect(ble().connect).toHaveBeenCalledTimes(2);
          expect(ble().startScanWithOptions).not.toHaveBeenCalled();
          dropScale();
        }),
      );

      it(
        'connects nothing when the scale is forgotten while the scan-based reconnect waits',
        withMockClock(async () => {
          // Arrange: the link dropped, the reconnect found the scale.
          const { callbacks } = await connectPyxis();
          callbacks.lost();
          await advance(1_100);
          scans[scans.length - 1]({ id: NEW_ID });
          await advance(600);

          // Act: the user forgets the scale during the 2 s wait.
          settings = {};
          await advance(20_000);

          // Assert
          expect(ble().connect).toHaveBeenCalledTimes(1);
          dropScale();
        }),
      );

      it(
        'with "stay connected" off, starts no scan after a failed direct connect once the app is in the background',
        withMockClock(async () => {
          // Arrange: the direct connect after a stall is pending.
          settings = {
            scale_id: NEW_ID,
            bluetooth_scale_stay_connected: false,
          };
          const active = spyOn(
            TestBed.inject(UIHelper),
            'isActualAppStateActive',
          ).and.returnValue(true);
          const { scale } = await connectPyxis();
          scale.connectionStalled.emit({ receivedData: true });
          await advance(400);
          expect(ble().connect).toHaveBeenCalledTimes(2);

          // Act: the app goes to the background, the direct connect fails.
          active.and.returnValue(false);
          connections.get(NEW_ID).lost();
          await advance(20_000);

          // Assert
          expect(ble().startScanWithOptions).not.toHaveBeenCalled();
          expect(ble().connect).toHaveBeenCalledTimes(2);
          dropScale();
        }),
      );

      it(
        'with "stay connected" off, connects nothing by id once the app went to the background during its pause',
        withMockClock(async () => {
          // Arrange
          settings = {
            scale_id: NEW_ID,
            bluetooth_scale_stay_connected: false,
          };
          const active = spyOn(
            TestBed.inject(UIHelper),
            'isActualAppStateActive',
          ).and.returnValue(true);
          const { scale } = await connectPyxis();
          scale.connectionStalled.emit({ receivedData: true });
          await advance(200);

          // Act
          active.and.returnValue(false);
          await advance(20_000);

          // Assert
          expect(ble().connect).toHaveBeenCalledTimes(1);
          expect(ble().startScanWithOptions).not.toHaveBeenCalled();
          dropScale();
        }),
      );

      it(
        'starts no scan when the scale was forgotten while it connected by id',
        withMockClock(async () => {
          // Arrange
          const { scale } = await connectPyxis();
          scale.connectionStalled.emit({ receivedData: true });
          await advance(400);

          // Act: the user forgets the scale; the direct connect gives no answer.
          settings = {};
          await advance(25_000);

          // Assert
          expect(ble().startScanWithOptions).not.toHaveBeenCalled();
          expect(ble().connect).toHaveBeenCalledTimes(2);
          dropScale();
        }),
      );

      it(
        'counts silent stalls from zero again after a connection that sent valid frames',
        withMockClock(async () => {
          // Arrange: two stalls without a valid frame.
          await connectPyxis();
          for (let stall = 1; stall <= 2; stall++) {
            await advance(5_500);
            connections.get(NEW_ID).connected(pyxis);
            await advance(0);
          }
          const before = ble().connect.calls.count();

          // Arrange: a healthy minute, ended by an ordinary disconnect.
          await sendFramesFor(60_000);
          connections.get(NEW_ID).lost();
          await advance(1_100);
          scans[scans.length - 1]({ id: NEW_ID });
          await advance(20_000);
          expect(ble().connect).toHaveBeenCalledTimes(before + 1);
          connections.get(NEW_ID).connected(pyxis);
          await advance(0);

          // Act: one stall without a valid frame on the new connection.
          await advance(5_500);

          // Assert: it is reconnected.
          expect(ble().connect).toHaveBeenCalledTimes(before + 2);
          dropScale();
        }),
      );
    });

    it(
      'on iOS, with "stay connected" off, connects nothing once the app went to the background during the 2 s wait',
      withMockClock(async () => {
        // Arrange
        spyOn(Capacitor, 'getPlatform').and.returnValue('ios');
        settings = { scale_id: NEW_ID, bluetooth_scale_stay_connected: false };
        const active = spyOn(
          TestBed.inject(UIHelper),
          'isActualAppStateActive',
        ).and.returnValue(true);
        const { scale } = await connectPyxis();
        scale.connectionStalled.emit({ receivedData: true });
        await advance(1_000);

        // Act
        active.and.returnValue(false);
        await advance(10_000);

        // Assert
        expect(globalScope.ble.connect).toHaveBeenCalledTimes(1);
        dropScale();
      }),
    );

    it(
      'on iOS, still waits 2 s before it connects again after a stall',
      withMockClock(async () => {
        // Arrange
        spyOn(Capacitor, 'getPlatform').and.returnValue('ios');
        const { scale } = await connectPyxis();

        // Act
        scale.connectionStalled.emit({ receivedData: true });
        await advance(1_999);

        // Assert
        expect(globalScope.ble.connect).toHaveBeenCalledTimes(1);
        await advance(1);
        expect(globalScope.ble.connect).toHaveBeenCalledTimes(2);
        dropScale();
      }),
    );
  });

  describe('callbacks of a device no longer in use', () => {
    async function connectEach() {
      await service.autoConnectScale(ScaleType.LUNAR, OLD_ID);
      const scale = connections.get(OLD_ID);
      await service.autoConnectPressureDevice(PressureType.POPSICLE, OLD_ID);
      const pressure = connections.get(OLD_ID);
      await service.autoConnectTemperatureDevice(TemperatureType.ETI, OLD_ID);
      const temperature = connections.get(OLD_ID);
      await service.autoConnectRefractometerDevice(
        RefractometerType.R2,
        OLD_ID,
      );
      const refractometer = connections.get(OLD_ID);
      return [scale, pressure, temperature, refractometer];
    }

    it('keeps the new device of each kind when the old one disconnects late', async () => {
      const lost = await connectEach();
      const current = [
        new FakeScale(NEW_ID),
        new FakePressure(NEW_ID),
        new FakeThermometer(NEW_ID),
        new FakeRefractometer(NEW_ID),
      ] as const;
      service.scale = current[0];
      service.pressureDevice = current[1];
      service.temperatureDevice = current[2];
      service.refractometerDevice = current[3];

      lost.forEach((callbacks) => callbacks.lost());

      expect(service.getScale()).toBe(current[0]);
      expect(service.getPressureDevice()).toBe(current[1]);
      expect(service.getTemperatureDevice()).toBe(current[2]);
      expect(service.getRefractometerDevice()).toBe(current[3]);
      expect(events).toEqual([]);
    });

    it('still drops the device in use when it disconnects', async () => {
      const lost = await connectEach();
      service.scale = new FakeScale(OLD_ID.toLowerCase());
      service.pressureDevice = new FakePressure(OLD_ID);
      service.temperatureDevice = new FakeThermometer(OLD_ID);
      service.refractometerDevice = new FakeRefractometer(OLD_ID);

      lost.forEach((callbacks) => callbacks.lost());

      expect(service.getScale()).toBeNull();
      expect(service.getPressureDevice()).toBeNull();
      expect(service.getTemperatureDevice()).toBeNull();
      expect(service.getRefractometerDevice()).toBeNull();
      expect(events).toEqual([
        CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE,
        CoffeeBluetoothServiceEvent.DISCONNECTED_PRESSURE,
        CoffeeBluetoothServiceEvent.DISCONNECTED_TEMPERATURE,
        CoffeeBluetoothServiceEvent.DISCONNECTED_REFRACTOMETER,
      ]);
    });

    it('disconnects an old device of each kind that connects after the switch', async () => {
      const connected = await connectEach();
      settings = {
        scale_id: NEW_ID,
        pressure_id: NEW_ID,
        temperature_id: NEW_ID,
        refractometer_id: NEW_ID,
      };

      connected.forEach((callbacks) => callbacks.connected({ id: OLD_ID }));

      expect(service.getScale()).toBeNull();
      expect(service.getPressureDevice()).toBeNull();
      expect(service.getTemperatureDevice()).toBeNull();
      expect(service.getRefractometerDevice()).toBeNull();
      expect(events).toEqual([]);
      expect(globalScope.ble.withPromises.disconnect.calls.allArgs()).toEqual([
        [OLD_ID],
        [OLD_ID],
        [OLD_ID],
        [OLD_ID],
      ]);
    });
  });

  describe('disconnect by id', () => {
    it('disconnects a device without a device object', async () => {
      await service.disconnectById(OLD_ID);

      expect(globalScope.ble.withPromises.disconnect).toHaveBeenCalledOnceWith(
        OLD_ID,
      );
    });

    it('only logs a disconnect by id that failed', async () => {
      globalScope.ble.withPromises.disconnect.and.rejectWith(
        new Error('Peripheral not found'),
      );

      await expectAsync(service.disconnectById(OLD_ID)).toBeResolved();
      expect(
        logs.some((log) => log.includes('Peripheral not found')),
      ).toBeTrue();
    });
  });
});
