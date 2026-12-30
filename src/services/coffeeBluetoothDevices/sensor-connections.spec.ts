import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';

import { PressureType, TemperatureType } from '../../classes/devices';
import { BluetoothTypes } from '../../classes/devices/types';
import { advance, withMockClock } from '../../test-utils/fake-clock';
import { UIAnalytics } from '../uiAnalytics';
import { UIHelper } from '../uiHelper';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIToast } from '../uiToast';
import { CoffeeBluetoothDevicesService } from './coffee-bluetooth-devices.service';

const ID = 'AA:BB:CC:DD:EE:01';
const NAME = 'Geisinger Bruehthermometer';
const { PRESSURE, TEMPERATURE } = BluetoothTypes;

describe('One device as pressure sensor and thermometer', () => {
  const scope = window as unknown as { ble?: object };
  let service: CoffeeBluetoothDevicesService;
  let settings: Record<string, unknown>;
  let model: string;
  let native: { connected: (data: object) => void; lost: () => void };
  let connect: jasmine.Spy;
  let autoConnect: jasmine.Spy;
  let disconnect: jasmine.Spy;
  let stopNotification: jasmine.Spy;

  const answer = async () => {
    native.connected({
      id: ID,
      name: NAME,
      characteristics: [
        {
          service: 'b04f237a-b949-4e36-bf48-500017b198ee',
          characteristic: 'ccb58b04-e9aa-48ed-9b13-5aae125ee3d8',
          properties: ['Read', 'Notify'],
        },
      ],
    });
    await advance(0);
  };
  const asPressure = () =>
    service.autoConnectPressureDevice(PressureType.GEISINGER, ID);
  const asThermometer = () =>
    service.autoConnectTemperatureDevice(TemperatureType.GEISINGER, ID);

  beforeEach(() => {
    model = '2';
    settings = { pressure_id: ID, temperature_id: ID };
    const take = (
      _id: string,
      connected: (data: object) => void,
      lost: () => void,
    ) => (native = { connected, lost });
    connect = jasmine.createSpy('connect').and.callFake(take);
    autoConnect = jasmine.createSpy('autoConnect').and.callFake(take);
    disconnect = jasmine.createSpy('disconnect').and.resolveTo();
    stopNotification = jasmine.createSpy('stopNotification');
    scope.ble = {
      connect,
      autoConnect,
      startNotification: () => undefined,
      stopNotification,
      startScanWithOptions: () => undefined,
      read: (
        _id: string,
        _service: string,
        _characteristic: string,
        ok: (data: ArrayBuffer) => void,
      ) => ok(new TextEncoder().encode(model).buffer),
      withPromises: {
        disconnect,
        stopScan: () => Promise.resolve(),
        isEnabled: () => Promise.resolve(),
      },
    };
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
  });

  afterEach(() => delete scope.ble);

  it(
    'connects both over one connection at the start',
    withMockClock(async () => {
      await asPressure();
      await asThermometer();
      await answer();

      expect(service.getPressureDevice()?.device_id).toBe(ID);
      expect(service.getTemperatureDevice()?.device_id).toBe(ID);
      expect(connect).toHaveBeenCalledTimes(1);
      expect(autoConnect).not.toHaveBeenCalled();
    }),
  );

  it(
    'joins a thermometer that is connected, and lets each go alone',
    withMockClock(async () => {
      await asThermometer();
      await answer();
      const picked = service.connectPickedDevice(
        PRESSURE,
        PressureType.GEISINGER,
        ID,
      );
      await advance(0);
      expect(await picked).toBe('connected');
      expect(connect).not.toHaveBeenCalled();

      await service.disconnectPressureDevice(ID, false);
      expect(service.getPressureDevice()).toBeNull();
      expect(service.getTemperatureDevice()).not.toBeNull();
      expect(stopNotification).toHaveBeenCalledTimes(1);
      expect(disconnect).not.toHaveBeenCalled();

      await service.disconnectTemperatureDevice(ID, false);
      expect(disconnect).toHaveBeenCalledOnceWith(ID);
    }),
  );

  it(
    'keeps the pressure when the thermometer goes, and connects anew after both went',
    withMockClock(async () => {
      await asPressure();
      await asThermometer();
      await answer();
      await service.disconnectById(ID, TEMPERATURE);
      expect(disconnect).not.toHaveBeenCalled();
      await service.disconnectPressureDevice(ID, false);
      expect(disconnect).toHaveBeenCalledTimes(1);

      await asThermometer();
      expect(autoConnect).toHaveBeenCalledTimes(1);
      await answer();
      expect(service.getTemperatureDevice()).not.toBeNull();
      expect(service.getPressureDevice()).toBeNull();
    }),
  );

  it(
    'has both back after the connection was lost',
    withMockClock(async () => {
      await asPressure();
      await asThermometer();
      await answer();
      native.lost();
      expect(service.getPressureDevice()).toBeNull();
      expect(service.getTemperatureDevice()).toBeNull();
      expect(autoConnect).toHaveBeenCalledTimes(1);

      await answer();
      expect(service.getTemperatureDevice()).not.toBeNull();
      await advance(3_000);
      expect(service.getPressureDevice()).not.toBeNull();
      expect(connect).toHaveBeenCalledTimes(1);
    }),
  );

  it(
    'refuses the model without a pressure sensor and keeps it as a thermometer',
    withMockClock(async () => {
      model = '1';
      await asThermometer();
      await answer();
      const picked = service.connectPickedDevice(
        PRESSURE,
        PressureType.GEISINGER,
        ID,
      );
      await advance(0);

      expect(await picked).toBe('no-pressure');
      expect(service.getPressureDevice()).toBeNull();
      expect(service.getTemperatureDevice()).not.toBeNull();
      expect(disconnect).not.toHaveBeenCalled();
    }),
  );

  it(
    'finds a device that is connected as the other kind without a scan',
    withMockClock(async () => {
      await asThermometer();
      await answer();
      const found = jasmine.createSpy('found');
      service.scanForDevicesAndReport(PRESSURE).subscribe(found).unsubscribe();

      expect(found).toHaveBeenCalledOnceWith({
        id: ID,
        name: NAME,
        type: PressureType.GEISINGER,
      });
    }),
  );
});
