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
  BCAndroidNativeCalls,
  BluetoothPermissions,
} from '../../native/android-native-calls-plugin';
import {
  FakePressure,
  FakeRefractometer,
  FakeScale,
  FakeThermometer,
} from '../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../stores/devices/device-state';
import {
  advance,
  drainMicrotasks,
  flushTimers,
  useFakeClock,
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
  SCALE_SEARCH_MS,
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
  let granted: BluetoothPermissions;
  let native: jasmine.SpyObj<
    Pick<
      BCAndroidNativeCalls,
      'checkBluetoothPermissions' | 'requestBluetoothPermissions'
    >
  >;
  let platform: jasmine.Spy;
  let service: CoffeeBluetoothDevicesService;

  beforeEach(() => {
    granted = { location: false, bluetooth: false };
    native = jasmine.createSpyObj('BCAndroidNativeCalls', [
      'checkBluetoothPermissions',
      'requestBluetoothPermissions',
    ]);
    native.checkBluetoothPermissions.and.callFake(() =>
      Promise.resolve({ ...granted }),
    );
    native.requestBluetoothPermissions.and.callFake(() =>
      Promise.resolve({ ...granted }),
    );
    platform = spyOn(Capacitor, 'getPlatform').and.returnValue('android');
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
    (
      service as unknown as { androidNativeCalls: typeof native }
    ).androidNativeCalls = native;
  });

  for (const allowed of [true, false]) {
    it(`reports Bluetooth as the plugin does (${allowed})`, async () => {
      granted.bluetooth = allowed;

      expect(await service.hasBluetoothPermission()).toBe(allowed);
    });

    it(`reports location as the plugin does (${allowed})`, async () => {
      granted.location = allowed;

      expect(await service.hasLocationPermission()).toBe(allowed);
    });
  }

  it('takes a missing permission for askable unless the plugin says no', async () => {
    // Older versions of the plugin do not tell.
    expect(await service.permissionAskable()).toBeTrue();

    granted.askable = true;
    expect(await service.permissionAskable()).toBeTrue();

    granted.askable = false;
    expect(await service.permissionAskable()).toBeFalse();
  });

  it('asks for Bluetooth and reports the answer', async () => {
    native.requestBluetoothPermissions.and.resolveTo({
      location: false,
      bluetooth: true,
    });

    expect(await service.requestBluetoothPermissions()).toBeTrue();
    expect(native.requestBluetoothPermissions).toHaveBeenCalledOnceWith({
      permission: 'bluetooth',
    });
  });

  it('asks for location and reports a denial', async () => {
    expect(await service.requestLocationPermissions()).toBeFalse();
    expect(native.requestBluetoothPermissions).toHaveBeenCalledOnceWith({
      permission: 'location',
    });
  });

  it('takes a failing plugin as a missing permission', async () => {
    native.checkBluetoothPermissions.and.rejectWith(new Error('failed'));
    native.requestBluetoothPermissions.and.rejectWith(new Error('failed'));

    expect(await service.hasBluetoothPermission()).toBeFalse();
    expect(await service.hasLocationPermission()).toBeFalse();
    expect(await service.requestBluetoothPermissions()).toBeFalse();
    expect(await service.requestLocationPermissions()).toBeFalse();
  });

  it('needs no permission outside Android', async () => {
    platform.and.returnValue('ios');

    expect(await service.hasBluetoothPermission()).toBeTrue();
    expect(await service.hasLocationPermission()).toBeTrue();
    expect(native.checkBluetoothPermissions).not.toHaveBeenCalled();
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
        {
          provide: UIToast,
          useValue: {
            showInfoToast: toast,
            showNoteToast: toast,
            showErrorToast: toast,
          },
        },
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

  it('lets the scale end its notifications before it disconnects, while it is still connected', async () => {
    const order: string[] = [];
    const scale = new FakeScale();
    spyOn(scale, 'disconnectTriggered').and.callFake(() => order.push('scale'));
    globalScope.ble.withPromises.disconnect.and.callFake(async () => {
      order.push('ble');
    });
    service.scale = scale;

    expect(await service.disconnect('scale', false)).toBeTrue();

    expect(order).toEqual(['scale', 'ble']);
    expect(state.scaleConnected()).toBeFalse();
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

describe('CoffeeBluetoothDevicesService connection message', () => {
  const ADDRESS = 'AA:BB:CC:DD:EE:0A';
  const globalScope = window as unknown as { ble?: object };
  let service: CoffeeBluetoothDevicesService;
  let settings: Record<string, unknown>;
  let toast: jasmine.Spy;
  /** What the device calls itself. */
  let name: string | undefined;

  useFakeClock();

  beforeEach(() => {
    name = 'Bench 7';
    settings = {
      bluetooth_devices_show_connection_messages: true,
      refractometer_test_number: 1,
    };
    toast = jasmine.createSpy('showInfoToast');
    const connect = (id: string, connected: (data: object) => void) =>
      connected({ id, name, characteristics: [] });
    const nothing = () => undefined;
    globalScope.ble = {
      connect,
      autoConnect: connect,
      startNotification: nothing,
      write: nothing,
      writeWithoutResponse: nothing,
    };
    TestBed.configureTestingModule({
      providers: [
        CoffeeBluetoothDevicesService,
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => settings },
        },
        { provide: TranslateService, useValue: { instant: (k: string) => k } },
        {
          provide: UIToast,
          useValue: {
            showInfoToast: toast,
            showNoteToast: toast,
            showErrorToast: toast,
          },
        },
        { provide: UIHelper, useValue: {} },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
      ],
    });
    service = TestBed.inject(CoffeeBluetoothDevicesService);
  });

  afterEach(() => {
    delete globalScope.ble;
  });

  const KINDS = [
    {
      kind: BluetoothTypes.SCALE,
      key: 'SCALE',
      type: ScaleType.SMARTCHEF,
      connect: () => {
        service.useScale(ADDRESS, true);
        return service.autoConnectScale(ScaleType.SMARTCHEF, ADDRESS);
      },
    },
    {
      kind: BluetoothTypes.PRESSURE,
      key: 'PRESSURE',
      type: PressureType.POPSICLE,
      connect: () =>
        service.autoConnectPressureDevice(PressureType.POPSICLE, ADDRESS),
    },
    {
      kind: BluetoothTypes.TEMPERATURE,
      key: 'TEMPERATURE',
      type: TemperatureType.ETI,
      connect: () =>
        service.autoConnectTemperatureDevice(TemperatureType.ETI, ADDRESS),
    },
    {
      kind: BluetoothTypes.TDS,
      key: 'REFRACTOMETER',
      type: RefractometerType.R2,
      connect: () =>
        service.autoConnectRefractometerDevice(RefractometerType.R2, ADDRESS),
    },
  ];

  /** What is shown once the device is connected, and what a screen reader hears: the same without words of its own. */
  async function told(
    connect: () => Promise<void>,
  ): Promise<{ shown: string; said: string }> {
    await connect();
    // Some drivers tell their device something a little later.
    await flushTimers();
    expect(toast).toHaveBeenCalledTimes(1);
    const [shown, , said] = toast.calls.mostRecent().args as string[];
    return { shown, said: said ?? shown };
  }

  for (const { kind, key, type, connect } of KINDS) {
    const connected = `${key}.CONNECTED_SUCCESSFULLY`;

    it(`names a device the app does not know yet by what it calls itself (${key})`, async () => {
      const { shown, said } = await told(connect);

      expect(shown).toBe(`${connected} - Bench 7`);
      expect(said).toContain('Bench 7');
      expect(said).not.toContain(ADDRESS);
    });

    it(`names a known device as the user does (${key})`, async () => {
      settings.known_bluetooth_devices = [
        { kind, type, id: ADDRESS, name: 'Bench 7', label: 'Kitchen' },
      ];
      const { shown, said } = await told(connect);

      expect(shown).toBe(`${connected} - Kitchen`);
      expect(said).toContain('Kitchen');
      expect(said).not.toContain(ADDRESS);
    });

    it(`names a device without a name by its type, never by its address (${key})`, async () => {
      name = undefined;
      const { shown, said } = await told(connect);

      expect(shown).toBe(`${connected} - ${type}`);
      expect(said).toContain(type);
      expect(said).not.toContain(ADDRESS);
    });
  }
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
        {
          provide: UIToast,
          useValue: {
            showInfoToast: () => undefined,
            showNoteToast: () => undefined,
            showErrorToast: () => undefined,
          },
        },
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

    it(
      'passes over other devices until it finds the one searched for',
      withMockClock(async () => {
        let found: boolean | undefined;
        void service
          .findDeviceWithDirectId(NEW_ID, 8000)
          .then((result) => (found = result));
        await advance(1000);

        scans[0]({ id: OLD_ID });
        await drainMicrotasks();
        expect(found).toBeUndefined();
        expect(globalScope.ble.withPromises.stopScan).not.toHaveBeenCalled();

        scans[0]({ id: NEW_ID });
        await drainMicrotasks();
        expect(found).toBeTrue();
        expect(globalScope.ble.withPromises.stopScan).toHaveBeenCalledTimes(1);
        await advance(8000);
      }),
    );

    it('reports a thermometer with its type and passes over other devices', () => {
      const found = jasmine.createSpy('found');
      subscriptions.add(
        service
          .scanForDevicesAndReport(BluetoothTypes.TEMPERATURE)
          .subscribe(found),
      );

      scans[0]({ id: OLD_ID, name: 'Not a thermometer' });
      scans[0]({ id: NEW_ID, name: 'ThermaQ Blue' });

      expect(found).toHaveBeenCalledOnceWith({
        id: NEW_ID,
        name: 'ThermaQ Blue',
        type: TemperatureType.ETI,
      });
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

  describe('scale without the characteristics its driver needs', () => {
    const unusable = { id: NEW_ID, name: 'ACAIA', characteristics: [] };

    it('is reported as failed at once and disconnected', async () => {
      const picked = service.connectPickedDevice(
        BluetoothTypes.SCALE,
        ScaleType.LUNAR,
        NEW_ID,
      );
      await drainMicrotasks();
      connections.get(NEW_ID).connected(unusable);

      expect(await picked).toBe('failed');
      expect(service.getScale()).toBeNull();
      expect(globalScope.ble.withPromises.disconnect).toHaveBeenCalledOnceWith(
        NEW_ID,
      );
      expect(events).not.toContain(CoffeeBluetoothServiceEvent.CONNECTED_SCALE);
      expect(logs.some((log) => log.includes('cannot be used'))).toBeTrue();
    });

    it(
      'is not connected again when the plugin reports the disconnect',
      withMockClock(async () => {
        service.useScale(NEW_ID, true);
        void service.autoConnectScale(ScaleType.LUNAR, NEW_ID);
        await drainMicrotasks();
        const { connected, lost } = connections.get(NEW_ID);
        connected(unusable);
        lost();

        await advance(20_000);

        expect(globalScope.ble.connect).toHaveBeenCalledTimes(1);
      }),
    );
  });

  describe('scale that goes silent', () => {
    async function connectScale() {
      service.useScale(NEW_ID, true);
      service.scale = new FakeScale(NEW_ID);
      const scale = service.scale;
      void service.autoConnectScale(ScaleType.LUNAR, NEW_ID);
      await drainMicrotasks();
      const callbacks = connections.get(NEW_ID);
      callbacks.connected({ id: NEW_ID });
      events.length = 0;
      return { scale, callbacks };
    }

    it(
      'is disconnected and connected again, once, also when the plugin reports the disconnect',
      withMockClock(async () => {
        const { scale, callbacks } = await connectScale();

        scale.connectionLost.emit();
        callbacks.lost();
        await drainMicrotasks();

        expect(
          globalScope.ble.withPromises.disconnect,
        ).toHaveBeenCalledOnceWith(NEW_ID);
        expect(service.getScale()).toBeNull();
        expect(events).toEqual([
          CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE,
        ]);

        await advance(20_000);
        expect(globalScope.ble.connect).toHaveBeenCalledTimes(2);
      }),
    );

    it(
      'stays left when another scale is in use by now',
      withMockClock(async () => {
        const { scale } = await connectScale();
        const other = new FakeScale(OLD_ID);
        service.scale = other;

        scale.connectionLost.emit();
        await advance(20_000);

        expect(service.getScale()).toBe(other);
        expect(globalScope.ble.withPromises.disconnect).not.toHaveBeenCalled();
        expect(globalScope.ble.connect).toHaveBeenCalledTimes(1);
      }),
    );
  });

  describe('reconnecting a scale that went silent', () => {
    /** Answers the last connect of the scale; `hasSentData`: it sent something before it went silent. */
    function answer(hasSentData: boolean) {
      const scale = new FakeScale(NEW_ID);
      scale.hasSentData = hasSentData;
      service.scale = scale;
      connections.get(NEW_ID).connected({ id: NEW_ID });
      return scale;
    }
    async function start() {
      service.useScale(NEW_ID, true);
      void service.autoConnectScale(ScaleType.LUNAR, NEW_ID);
      await drainMicrotasks();
    }
    const connects = () => globalScope.ble.connect.calls.count();
    const android = () =>
      spyOn(Capacitor, 'getPlatform').and.returnValue('android');

    it(
      'connects by its id within half a second on Android, without a scan',
      withMockClock(async () => {
        android();
        await start();
        answer(true).connectionLost.emit();
        await advance(300);
        expect(connects()).toBe(1);

        await advance(200);
        expect(connects()).toBe(2);
        const scale = answer(true);
        await advance(20_000);

        expect(service.getScale()).toBe(scale);
        expect(connects()).toBe(2);
        expect(globalScope.ble.startScanWithOptions).not.toHaveBeenCalled();
      }),
    );

    it(
      'gives the direct connect up after 5 s and scans for the scale',
      withMockClock(async () => {
        android();
        globalScope.ble.withPromises.isEnabled.and.resolveTo(true);
        await start();
        answer(true).connectionLost.emit();
        await advance(500);
        const late = connections.get(NEW_ID);
        globalScope.ble.withPromises.disconnect.calls.reset();

        await advance(5_000);
        expect(
          globalScope.ble.withPromises.disconnect,
        ).toHaveBeenCalledOnceWith(NEW_ID);

        late.connected({ id: NEW_ID });
        expect(service.getScale()).toBeNull();

        await advance(20_000);
        expect(globalScope.ble.startScanWithOptions).toHaveBeenCalledTimes(1);
        expect(connects()).toBe(3);
      }),
    );

    it(
      'scans at once when the direct connect fails',
      withMockClock(async () => {
        android();
        globalScope.ble.withPromises.isEnabled.and.resolveTo(true);
        await start();
        answer(true).connectionLost.emit();
        await advance(500);

        connections.get(NEW_ID).lost();
        await advance(20_000);

        expect(globalScope.ble.startScanWithOptions).toHaveBeenCalledTimes(1);
        expect(connects()).toBe(3);
      }),
    );

    it(
      'connects nothing when no scale is wanted any more',
      withMockClock(async () => {
        android();
        await start();
        answer(true).connectionLost.emit();
        await advance(100);
        await service.leaveScale(NEW_ID);
        await advance(20_000);

        expect(connects()).toBe(1);
      }),
    );

    it(
      'ends after three connections in a row that sent nothing',
      withMockClock(async () => {
        android();
        await start();
        for (let i = 1; i <= 3; i++) {
          expect(connects()).toBe(i);
          answer(false).connectionLost.emit();
          await advance(500);
        }
        await advance(60_000);

        expect(connects()).toBe(3);
        expect(service.getScale()).toBeNull();
        expect(events).toContain(
          CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE,
        );
      }),
    );

    it(
      'counts anew after a connection that sent data',
      withMockClock(async () => {
        android();
        await start();
        for (const sentData of [false, false, true, false, false]) {
          answer(sentData).connectionLost.emit();
          await advance(500);
        }

        expect(connects()).toBe(6);
        answer(true);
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

  it(
    'stops reading a polled thermometer it disconnected, however often it is connected again',
    withMockClock(async () => {
      const read = jasmine.createSpy('read');
      Object.assign(globalScope.ble, { read });
      const connect = async () => {
        await service.autoConnectTemperatureDevice(
          TemperatureType.INKBIRD_INT11PB,
          OLD_ID,
        );
        connections.get(OLD_ID).connected({ id: OLD_ID, characteristics: [] });
      };

      // The app disconnects at every pause and connects again at every resume.
      for (let pause = 0; pause < 3; pause++) {
        await connect();
        await service.disconnectTemperatureDevice(OLD_ID, false);
      }
      await advance(5_000);
      expect(read).not.toHaveBeenCalled();

      await connect();
      await advance(5_000);
      expect(read).toHaveBeenCalledTimes(5);
      await service.disconnectTemperatureDevice(OLD_ID, false);
    }),
  );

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

describe('CoffeeBluetoothDevicesService with two scales', () => {
  const E = 'AA:BB:CC:DD:EE:0E';
  const F = 'AA:BB:CC:DD:EE:0F';
  const MOVE2 = 'AA:BB:CC:DD:EE:22';
  type Found = (device: { id: string; name?: string }) => void;
  interface Callbacks {
    connected: (data: object) => void;
    lost: () => void;
  }
  const globalScope = window as unknown as {
    ble?: {
      startScanWithOptions: jasmine.Spy;
      connect: jasmine.Spy;
      startNotification: jasmine.Spy;
      stopNotification: jasmine.Spy;
      withPromises: {
        stopScan: jasmine.Spy;
        disconnect: jasmine.Spy;
        isEnabled: jasmine.Spy;
      };
    };
  };
  let service: CoffeeBluetoothDevicesService;
  let deviceState: DeviceState;
  let settings: Record<string, unknown>;
  let scans: Found[];
  let connections: Map<string, Callbacks[]>;
  let scaleEvents: CoffeeBluetoothServiceEvent[];
  let active: boolean;
  let subscriptions: Subscription;

  function known(id: string) {
    return {
      kind: BluetoothTypes.SCALE,
      type: ScaleType.LUNAR,
      id,
      name: 'LUNAR-' + id.slice(-2),
      label: '',
      last_connected: 100,
      platform: 'android',
    };
  }

  function connectCalls(id: string): number {
    return globalScope.ble.connect.calls
      .allArgs()
      .filter((args) => args[0] === id).length;
  }

  function last(id: string): Callbacks {
    const list = connections.get(id) ?? [];
    return list[list.length - 1];
  }

  /** The newest scan reports the device. */
  function sight(id: string) {
    scans[scans.length - 1]({ id, name: 'LUNAR-' + id.slice(-2) });
  }

  beforeEach(() => {
    scans = [];
    connections = new Map();
    globalScope.ble = {
      startScanWithOptions: jasmine
        .createSpy('startScanWithOptions')
        .and.callFake((_services: string[], _options: unknown, found: Found) =>
          scans.push(found),
        ),
      connect: jasmine
        .createSpy('connect')
        .and.callFake(
          (id: string, connected: (data: object) => void, lost: () => void) =>
            connections.set(id, [
              ...(connections.get(id) ?? []),
              { connected, lost },
            ]),
        ),
      startNotification: jasmine.createSpy('startNotification'),
      stopNotification: jasmine.createSpy('stopNotification'),
      withPromises: {
        stopScan: jasmine.createSpy('stopScan').and.resolveTo(),
        disconnect: jasmine.createSpy('disconnect').and.resolveTo(),
        isEnabled: jasmine.createSpy('isEnabled').and.resolveTo(),
      },
    };
    settings = {
      scale_id: F,
      scale_type: ScaleType.LUNAR,
      known_bluetooth_devices: [known(E), known(F)],
      scale_setups: [
        { id: F, role: 'all' },
        { id: E, role: 'espresso' },
      ],
      bluetooth_scale_stay_connected: false,
      bluetooth_command_delay: 50,
    };
    scaleEvents = [];
    active = true;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        CoffeeBluetoothDevicesService,
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => settings },
        },
        { provide: TranslateService, useValue: { instant: (k: string) => k } },
        {
          provide: UIToast,
          useValue: {
            showInfoToast: () => undefined,
            showNoteToast: () => undefined,
            showErrorToast: () => undefined,
          },
        },
        {
          provide: UIHelper,
          useValue: { isActualAppStateActive: () => active },
        },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
      ],
    });
    service = TestBed.inject(CoffeeBluetoothDevicesService);
    deviceState = TestBed.inject(DeviceState);
    subscriptions = service.attachOnEvent().subscribe((event) => {
      if (
        event === CoffeeBluetoothServiceEvent.CONNECTED_SCALE ||
        event === CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE
      ) {
        scaleEvents.push(event);
      }
    });
  });

  afterEach(() => {
    subscriptions.unsubscribe();
    delete globalScope.ble;
  });

  /** Starts connecting the espresso scale up to `ble.connect`; resolves the connection to come. */
  async function connectEspresso(): Promise<{ result: Promise<string> }> {
    const result = service.connectScale(E, ScaleType.SMARTCHEF);
    await advance(0);
    sight(E);
    await advance(500);
    return { result };
  }

  it(
    'searches the wanted scale, connects it and tells it',
    withMockClock(async () => {
      const { result } = await connectEspresso();
      expect(deviceState.scaleSearch()).toEqual({ id: E, state: 'searching' });
      last(E).connected({ id: E, characteristics: [] });

      expect(await result).toBe('connected');
      expect(service.getScale()?.device_id).toBe(E);
      expect(scaleEvents).toEqual([
        CoffeeBluetoothServiceEvent.CONNECTED_SCALE,
      ]);
      expect(deviceState.scaleSearch()).toEqual({ id: E, state: 'connected' });
      expect(service.scaleTarget()).toBe(E);
    }),
  );

  it(
    'shows the scale that connected by its name, and says it as the scale row and the scale page do, so it is heard once',
    withMockClock(async () => {
      settings['bluetooth_devices_show_connection_messages'] = true;
      const showInfoToast = spyOn(TestBed.inject(UIToast), 'showInfoToast');
      const { result } = await connectEspresso();
      last(E).connected({ id: E, name: 'LUNAR-0E', characteristics: [] });
      await result;

      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'SCALE.CONNECTED_SUCCESSFULLY - LUNAR-0E',
        false,
        'LUNAR-0E, BLUETOOTH_DEVICE_CHOOSER.STATUS.CONNECTED',
      );
    }),
  );

  it(
    'reports a dropped connection as unplanned, not one it left to connect the same scale again',
    withMockClock(async () => {
      settings['bluetooth_devices_show_connection_messages'] = true;
      const showNoteToast = spyOn(TestBed.inject(UIToast), 'showNoteToast');
      const unplanned = () =>
        showNoteToast.calls
          .allArgs()
          .filter(([text]) => text === 'SCALE.DISCONNECTED_UNPLANNED').length;
      const { result } = await connectEspresso();
      const left = last(E);
      left.connected({ id: E, characteristics: [] });
      await result;

      const leaving = service.leaveScale(E);
      await advance(0);
      await leaving;
      const again = await connectEspresso();
      // iOS tells the end of the connection left only now.
      left.lost();
      await advance(0);
      expect(unplanned()).toBe(0);

      last(E).connected({ id: E, characteristics: [] });
      await again.result;
      last(E).lost();
      await advance(2000);
      expect(unplanned()).toBe(1);
    }),
  );

  it(
    'reconnects the espresso scale, which is not the stored scale, after it dropped',
    withMockClock(async () => {
      const { result } = await connectEspresso();
      last(E).connected({ id: E, characteristics: [] });
      await result;

      last(E).lost();
      await advance(2000);

      expect(connectCalls(E)).toBe(2);
      expect(scaleEvents).toEqual([
        CoffeeBluetoothServiceEvent.CONNECTED_SCALE,
        CoffeeBluetoothServiceEvent.DISCONNECTED_SCALE,
      ]);
    }),
  );

  it(
    'ends the reconnecting of the scale left behind on a switch, also in the middle of a pass',
    withMockClock(async () => {
      spyOn(Capacitor, 'getPlatform').and.returnValue('android');
      const granted = { location: true, bluetooth: true };
      (
        service as unknown as {
          androidNativeCalls: Partial<BCAndroidNativeCalls>;
        }
      ).androidNativeCalls = {
        checkBluetoothPermissions: () => Promise.resolve(granted),
      };
      const { result } = await connectEspresso();
      last(E).connected({ id: E, characteristics: [] });
      await result;
      last(E).lost();
      // The reconnecting scans for the espresso scale for 6 s.
      await advance(1000);

      const switched = service.connectScale(F, ScaleType.SMARTCHEF);
      await advance(0);
      sight(F);
      await advance(500);
      last(F).connected({ id: F, characteristics: [] });
      expect(await switched).toBe('connected');
      await advance(20_000);

      expect(connectCalls(E)).toBe(1);
      expect(service.getScale()?.device_id).toBe(F);
    }),
  );

  it(
    'disconnects a late connection of the scale left behind and ends its open connecting',
    withMockClock(async () => {
      const { result: pending } = await connectEspresso();

      const switched = service.connectScale(F, ScaleType.SMARTCHEF);
      await advance(0);
      expect(globalScope.ble.withPromises.disconnect).toHaveBeenCalledWith(E);
      expect(await pending).toBe('stale');

      last(E).connected({ id: E, characteristics: [] });
      expect(service.getScale()).toBeNull();
      expect(scaleEvents).toEqual([]);

      sight(F);
      await advance(500);
      last(F).connected({ id: F, characteristics: [] });
      expect(await switched).toBe('connected');
    }),
  );

  it(
    'ends a connecting of the same scale from the start, so one search and one connect run',
    withMockClock(async () => {
      // The start connects without a search of this kind.
      await service.autoConnectScale(ScaleType.SMARTCHEF, E);
      const { result } = await connectEspresso();

      expect(globalScope.ble.withPromises.disconnect).toHaveBeenCalledWith(E);
      expect(connectCalls(E)).toBe(2);
      last(E).connected({ id: E, characteristics: [] });
      expect(await result).toBe('connected');
    }),
  );

  it(
    'reports not found once connecting took its time, also on iOS where it waits without end',
    withMockClock(async () => {
      spyOn(Capacitor, 'getPlatform').and.returnValue('ios');
      const { result } = await connectEspresso();

      await advance(29_000);
      expect(deviceState.scaleSearch()?.state).toBe('searching');
      await advance(1000);

      expect(await result).toBe('not-found');
      expect(deviceState.scaleSearch()).toEqual({ id: E, state: 'not-found' });
      expect(globalScope.ble.withPromises.disconnect).toHaveBeenCalledWith(E);
      // No reconnecting starts for a scale that was not found.
      last(E).lost();
      await advance(10_000);
      expect(connectCalls(E)).toBe(1);
    }),
  );

  it(
    'reports not found after a search of its own that did not find the scale',
    withMockClock(async () => {
      const result = service.connectScale(E, ScaleType.SMARTCHEF);
      await advance(10_000);

      expect(await result).toBe('not-found');
      expect(connectCalls(E)).toBe(0);
    }),
  );

  it(
    'tells when Bluetooth is off',
    withMockClock(async () => {
      globalScope.ble.withPromises.isEnabled.and.rejectWith(new Error('off'));
      const result = service.connectScale(E, ScaleType.SMARTCHEF);
      await advance(0);

      expect(await result).toBe('not-found');
      expect(deviceState.scaleSearch()).toEqual({
        id: E,
        state: 'bluetooth-off',
      });
      expect(scans.length).toBe(0);
    }),
  );

  it(
    'tells when the app may not use Bluetooth, without asking during a brew',
    withMockClock(async () => {
      spyOn(service, 'hasBluetoothPermission').and.resolveTo(false);
      const asked = spyOn(service, 'requestBluetoothPermissions');
      const result = service.connectScale(E, ScaleType.SMARTCHEF);
      await advance(0);

      expect(deviceState.scaleSearch()).toEqual({ id: E, state: 'permission' });
      expect(scans.length).toBe(0);
      expect(asked).not.toHaveBeenCalled();
      await advance(60_000);
      expect(await result).toBe('not-found');
    }),
  );

  it(
    'keeps connecting after a failed attempt until its time is up',
    withMockClock(async () => {
      const { result } = await connectEspresso();

      // A connect that fails at once, as Android's GATT 133.
      last(E).lost();
      await advance(2000);
      expect(connectCalls(E)).toBe(2);
      expect(deviceState.scaleSearch()).toEqual({ id: E, state: 'searching' });

      last(E).connected({ id: E, characteristics: [] });
      expect(await result).toBe('connected');
    }),
  );

  it(
    'ends its search when another scale is wanted, so it does not stay searching',
    withMockClock(async () => {
      const result = service.connectScale(E, ScaleType.SMARTCHEF);
      await advance(0);
      expect(deviceState.scaleSearch()).toEqual({ id: E, state: 'searching' });

      // The start or the chooser wants the other scale meanwhile.
      service.useScale(F);

      expect(deviceState.scaleSearch()).toBeUndefined();
      await advance(SCALE_SEARCH_MS);
      expect(await result).toBe('stale');
    }),
  );

  it(
    'does not disconnect the scale wanted again while it ended an old connecting',
    withMockClock(async () => {
      service.scale = new FakeScale(E);
      let release: () => void = () => undefined;
      // The start still connects the filter scale; ending it takes a while.
      await service.autoConnectScale(ScaleType.SMARTCHEF, F);
      globalScope.ble.withPromises.disconnect.and.returnValue(
        new Promise<void>((resolve) => (release = resolve)),
      );
      const pending = service.connectScale(F, ScaleType.SMARTCHEF);
      await advance(0);

      // Back to the espresso scale, which is still connected.
      expect(await service.connectScale(E, ScaleType.SMARTCHEF)).toBe(
        'connected',
      );
      release();

      expect(await pending).toBe('stale');
      expect(service.getScale()?.device_id).toBe(E);
      expect(deviceState.scaleSearch()).toEqual({ id: E, state: 'connected' });
    }),
  );

  it(
    'waits for the search of the Move 2, so both are found',
    withMockClock(async () => {
      let move2: boolean | undefined;
      void service
        .findDeviceWithDirectId(MOVE2, 6000)
        .then((found) => (move2 = found));
      await advance(1000);
      expect(scans.length).toBe(1);

      const result = service.connectScale(E, ScaleType.SMARTCHEF);
      await advance(100);
      // The scale search did not take the scan of the Move 2.
      expect(scans.length).toBe(1);
      sight(MOVE2);
      await advance(0);
      expect(move2).toBeTrue();

      sight(E);
      await advance(500);
      last(E).connected({ id: E, characteristics: [] });
      expect(await result).toBe('connected');
    }),
  );

  it(
    'searches again when another caller took the scan instead of reporting not found',
    withMockClock(async () => {
      const result = service.connectScale(E, ScaleType.SMARTCHEF);
      await advance(1000);
      const other = service
        .scanForDevicesAndReport(BluetoothTypes.SCALE)
        .subscribe({ error: () => undefined });
      other.unsubscribe();
      await advance(0);

      sight(E);
      await advance(500);
      last(E).connected({ id: E, characteristics: [] });
      expect(await result).toBe('connected');
      // The displaced search still ends at its time.
      await advance(SCALE_SEARCH_MS);
    }),
  );

  it(
    'keeps the connected scale when it is the wanted one',
    withMockClock(async () => {
      service.scale = new FakeScale(E);

      expect(await service.connectScale(E, ScaleType.SMARTCHEF)).toBe(
        'connected',
      );
      expect(scans.length).toBe(0);
    }),
  );

  it(
    'leaves a scale without its role and without reconnecting it',
    withMockClock(async () => {
      const { result } = await connectEspresso();
      last(E).connected({ id: E, characteristics: [] });
      await result;

      expect(await service.leaveScale(E)).toBeTrue();
      last(E).lost();
      await advance(10_000);

      expect(service.getScale()).toBeNull();
      expect(service.scaleTarget()).toBe('');
      expect(connectCalls(E)).toBe(1);
      expect(deviceState.scaleSearch()).toBeUndefined();
      // A scale not connected is left by its id.
      expect(await service.leaveScale(F)).toBeTrue();
      expect(globalScope.ble.withPromises.disconnect).toHaveBeenCalledWith(F);
    }),
  );

  it('ends a trial of the chooser, so only a scale set up is wanted again', () => {
    service.useScale('AA:BB:CC:DD:EE:99', true);
    service.endScaleTrial();

    expect(service.scaleTarget()).toBe(F);
  });

  it('drops only its own scale on disconnect', async () => {
    service.scale = new FakeScale(F);

    await service.disconnect(E, false);

    expect(service.getScale()?.device_id).toBe(F);
  });

  it('wants the stored scale until one is chosen, and only a scale set up', () => {
    expect(service.scaleTarget()).toBe(F);
    service.useScale(E);
    expect(service.scaleTarget()).toBe(E);
    service.useScale('AA:BB:CC:DD:EE:99');
    expect(service.scaleTarget()).toBe(F);
    service.useScale('AA:BB:CC:DD:EE:99', true);
    expect(service.scaleTarget()).toBe('AA:BB:CC:DD:EE:99');
  });

  it(
    'keeps reconnecting in the background by the setting of the scale',
    withMockClock(async () => {
      settings = {
        ...settings,
        scale_setups: [
          { id: F, role: 'all' },
          { id: E, role: 'espresso', stay_connected: true },
        ],
      };
      const { result } = await connectEspresso();
      last(E).connected({ id: E, characteristics: [] });
      await result;
      active = false;

      last(E).lost();
      await advance(2000);

      expect(connectCalls(E)).toBe(2);
    }),
  );
});
