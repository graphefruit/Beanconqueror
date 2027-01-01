import { TestBed } from '@angular/core/testing';

import { Capacitor } from '@capacitor/core';
import { TranslateService } from '@ngx-translate/core';

import { PressureType, TemperatureType } from '../../classes/devices';
import { BluetoothTypes } from '../../classes/devices/types';
import { advance, withMockClock } from '../../test-utils/fake-clock';
import { UIAnalytics } from '../uiAnalytics';
import { UIHelper } from '../uiHelper';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIToast } from '../uiToast';
import {
  CoffeeBluetoothDevicesService,
  CoffeeBluetoothServiceEvent,
} from './coffee-bluetooth-devices.service';

const ID = 'AA:BB:CC:DD:EE:01';
const NAME = 'Geisinger Bruehthermometer';
const { PRESSURE, TEMPERATURE } = BluetoothTypes;

describe('One device as pressure sensor and thermometer', () => {
  const scope = window as unknown as { ble?: object };
  let service: CoffeeBluetoothDevicesService;
  let settings: Record<string, unknown>;
  let model: string;
  let native: {
    connected: (data: object) => void;
    lost: (reason?: unknown) => void;
  };
  let connect: jasmine.Spy;
  let autoConnect: jasmine.Spy;
  let disconnect: jasmine.Spy;
  let stopNotification: jasmine.Spy;
  let toast: jasmine.Spy;

  const answer = async (properties = ['Read', 'Notify']) => {
    native.connected({
      id: ID,
      name: NAME,
      characteristics: [
        {
          service: 'b04f237a-b949-4e36-bf48-500017b198ee',
          characteristic: 'ccb58b04-e9aa-48ed-9b13-5aae125ee3d8',
          properties,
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
    settings = {};
    const take = (
      _id: string,
      connected: (data: object) => void,
      lost: () => void,
    ) => (native = { connected, lost });
    connect = jasmine.createSpy('connect').and.callFake(take);
    autoConnect = jasmine.createSpy('autoConnect').and.callFake(take);
    disconnect = jasmine.createSpy('disconnect').and.resolveTo();
    stopNotification = jasmine.createSpy('stopNotification');
    toast = jasmine.createSpy('showInfoToast');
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
        {
          provide: UIToast,
          useValue: {
            showInfoToast: toast,
            showNoteToast: toast,
            showErrorToast: toast,
          },
        },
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
      settings = { pressure_id: ID, temperature_id: ID };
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
    'hands the connection of a device without a pressure sensor over to the thermometer',
    withMockClock(async () => {
      model = '1';
      const picked = service.connectPickedDevice(
        PRESSURE,
        PressureType.GEISINGER,
        ID,
      );
      await answer();
      expect(await picked).toBe('no-pressure');
      expect(disconnect).not.toHaveBeenCalled();

      const instead = service.connectPickedDevice(
        TEMPERATURE,
        TemperatureType.GEISINGER,
        ID,
      );
      await advance(0);
      expect(await instead).toBe('connected');
      await service.disconnectById(ID, PRESSURE);

      expect(service.getTemperatureDevice()).not.toBeNull();
      expect(autoConnect).not.toHaveBeenCalled();
      expect(disconnect).not.toHaveBeenCalled();
    }),
  );

  it(
    'says that the model was not read and lets the device go',
    withMockClock(async () => {
      model = '?';
      const picked = service.connectPickedDevice(
        PRESSURE,
        PressureType.GEISINGER,
        ID,
      );
      await answer();
      expect(await picked).toBe('model-unread');
      expect(service.getPressureDevice()).toBeNull();
      expect(disconnect).toHaveBeenCalledOnceWith(ID);
    }),
  );

  it(
    'does not ask a pressure sensor that is set up for its model again',
    withMockClock(async () => {
      settings = { pressure_id: ID };
      model = '?';
      await asPressure();
      await answer();
      expect(service.getPressureDevice()).not.toBeNull();
    }),
  );

  it(
    'knows which device can be used as the other kind too',
    withMockClock(async () => {
      expect(await service.canAlsoBe(PRESSURE, ID)).toBeFalse();
      await asThermometer();
      await answer();
      expect(await service.canAlsoBe(PRESSURE, ID)).toBeTrue();
      expect(await service.canAlsoBe(TEMPERATURE, ID)).toBeTrue();
      model = '1';
      expect(await service.canAlsoBe(PRESSURE, ID)).toBeFalse();
      model = '?';
      expect(await service.canAlsoBe(PRESSURE, ID)).toBe('model-unread');
    }),
  );

  it(
    'connects both again after Bluetooth was off, and tells of the loss once',
    withMockClock(async () => {
      settings = {
        pressure_id: ID,
        temperature_id: ID,
        bluetooth_devices_show_connection_messages: true,
      };
      await asPressure();
      await asThermometer();
      await answer();
      toast.calls.reset();
      // The plugin refuses at once and starts nothing.
      autoConnect.and.callFake(
        (_id: string, _connected: unknown, lost: (reason: string) => void) =>
          lost('Bluetooth is disabled'),
      );
      native.lost({ id: ID });
      await advance(2_500);
      expect(connect).toHaveBeenCalledTimes(2);

      native.lost('Bluetooth is disabled');
      await advance(2_500);
      expect(connect).toHaveBeenCalledTimes(3);
      expect(
        toast.calls
          .allArgs()
          .filter(([text]) => text === 'TEMPERATURE.DISCONNECTED_UNPLANNED')
          .length,
      ).toBe(1);

      await answer();
      expect(service.getPressureDevice()).not.toBeNull();
      expect(service.getTemperatureDevice()).not.toBeNull();
    }),
  );

  describe('on Android', () => {
    beforeEach(() => {
      spyOn(Capacitor, 'getPlatform').and.returnValue('android');
      settings = { pressure_id: ID, temperature_id: ID };
    });

    it(
      'asks for the connection anew after each loss, so that a scan does not drop the device',
      withMockClock(async () => {
        await asThermometer();
        await asPressure();
        await answer();
        for (let loss = 1; loss <= 2; loss++) {
          const before = autoConnect.calls.count();
          native.lost({ id: ID });
          expect(autoConnect.calls.count()).toBe(before + 1);
          await answer();
          await advance(20_000);
          expect(service.getPressureDevice()).not.toBeNull();
          expect(service.getTemperatureDevice()).not.toBeNull();
        }
        expect(connect).not.toHaveBeenCalled();
      }),
    );

    it(
      'connects the pressure sensor by itself once the thermometer has gone',
      withMockClock(async () => {
        await asThermometer();
        await asPressure();
        await answer();
        await service.disconnectTemperatureDevice(ID, false);
        settings = { pressure_id: ID };
        native.lost({ id: ID });
        await advance(20_000);
        expect(connect).toHaveBeenCalledTimes(1);
        await answer();
        expect(service.getPressureDevice()).not.toBeNull();
        expect(service.getTemperatureDevice()).toBeNull();
      }),
    );

    it(
      'asks again when a direct connection got no answer in its time',
      withMockClock(async () => {
        await asPressure();
        await asThermometer();
        expect(autoConnect).not.toHaveBeenCalled();
        // Bluetooth went off and on; the app is paused and comes back.
        await advance(40_000);
        await service.disconnectPressureDevice(ID, false);
        await asPressure();
        expect(autoConnect).toHaveBeenCalledTimes(1);
        await answer();
        expect(service.getPressureDevice()).not.toBeNull();
        expect(service.getTemperatureDevice()).not.toBeNull();
      }),
    );

    it(
      'does not rely on a connecting that Bluetooth turned off may have ended',
      withMockClock(async () => {
        await asThermometer();
        await asPressure();
        expect(autoConnect).toHaveBeenCalledTimes(2);
        await answer();
        expect(service.getPressureDevice()).not.toBeNull();
        expect(service.getTemperatureDevice()).not.toBeNull();
      }),
    );
  });

  it(
    'ends the reading of a pressure sensor that is made anew',
    withMockClock(async () => {
      settings = { pressure_id: ID, temperature_id: ID };
      await asThermometer();
      await answer(['Read']);
      await asPressure();
      await advance(0);
      const first = service.getPressureDevice();
      await asPressure();
      await advance(0);
      const second = service.getPressureDevice();
      expect(second).not.toBe(first);

      model = '7.5';
      await advance(1_000);
      expect(second?.getPressure()).toBe(7.5);
      expect(first?.getPressure()).not.toBe(7.5);
      await service.disconnectPressureDevice(ID, false);
    }),
  );

  it(
    'ends the connecting of a picked device when it is aborted, and not later again',
    withMockClock(async () => {
      const pairing = new AbortController();
      const picked = service.connectPickedDevice(
        PRESSURE,
        PressureType.GEISINGER,
        ID,
        undefined,
        pairing.signal,
      );
      await advance(0);
      pairing.abort();
      expect(await picked).toBe('failed');
      await advance(60_000);
      expect(disconnect).toHaveBeenCalledOnceWith(ID);
    }),
  );

  it(
    'makes the pressure sensor once when the thermometer brings the connection back',
    withMockClock(async () => {
      settings = { pressure_id: ID, temperature_id: ID };
      await asThermometer();
      await asPressure();
      await answer();
      const events: CoffeeBluetoothServiceEvent[] = [];
      service.attachOnEvent().subscribe((event) => events.push(event));
      native.lost({ id: ID });
      await answer();
      await advance(3_000);

      expect(service.getPressureDevice()).not.toBeNull();
      expect(
        events.filter(
          (event) => event === CoffeeBluetoothServiceEvent.CONNECTED_PRESSURE,
        ).length,
      ).toBe(1);
      expect(connect).not.toHaveBeenCalled();
    }),
  );

  it(
    'leaves an ESPROFILE as it was: no shared connection, not found as the other kind',
    withMockClock(async () => {
      await service.autoConnectTemperatureDevice(
        TemperatureType.COFFEESENSOR,
        ID,
      );
      native.connected({ id: ID, name: 'ESPROFILE', characteristics: [] });
      const found = jasmine.createSpy('found');
      service.scanForDevicesAndReport(PRESSURE).subscribe(found).unsubscribe();
      expect(found).not.toHaveBeenCalled();

      await service.autoConnectPressureDevice(PressureType.COFFEESENSOR, ID);
      expect(connect).toHaveBeenCalledTimes(1);
      native.connected({ id: ID, name: 'ESPROFILE', characteristics: [] });
      stopNotification.calls.reset();
      await service.disconnectPressureDevice(ID, false);
      expect(stopNotification).not.toHaveBeenCalled();
      expect(disconnect).toHaveBeenCalledOnceWith(ID);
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
