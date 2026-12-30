import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { BluetoothTypes } from '../../../classes/devices/types';
import { Settings } from '../../../classes/settings/settings';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { CoffeeBluetoothDevicesService } from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { DeepReadonly } from '../../core/read-only';
import { SettingsCommands } from '../../settings/settings-commands';
import { SettingsStore } from '../../settings/settings.store';
import { SensorPairs } from '../sensor-pairs';

const { PRESSURE, TEMPERATURE, SCALE } = BluetoothTypes;
const DEVICE = { id: 'G1', type: 'GEISINGER', name: 'G', title: 'Geisinger' };
const never = new AbortController().signal;

describe('SensorPairs', () => {
  let settings: ReturnType<typeof signal<DeepReadonly<ISettings>>>;
  let bluetooth: Record<
    | 'canAlsoBe'
    | 'connectPickedDevice'
    | 'autoConnectPressureDevice'
    | 'autoConnectTemperatureDevice'
    | 'disconnectById'
    | 'disconnectPressureDevice'
    | 'disconnectTemperatureDevice',
    jasmine.Spy
  >;
  let showConfirm: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let connected: jasmine.Spy;
  let storing: boolean;
  let pairs: SensorPairs;

  beforeEach(() => {
    storing = true;
    settings = signal<DeepReadonly<ISettings>>(new Settings());
    bluetooth = {
      canAlsoBe: jasmine.createSpy().and.resolveTo(true),
      connectPickedDevice: jasmine.createSpy().and.resolveTo('connected'),
      autoConnectPressureDevice: jasmine.createSpy().and.resolveTo(),
      autoConnectTemperatureDevice: jasmine.createSpy().and.resolveTo(),
      disconnectById: jasmine.createSpy().and.resolveTo(),
      disconnectPressureDevice: jasmine.createSpy().and.resolveTo(true),
      disconnectTemperatureDevice: jasmine.createSpy().and.resolveTo(true),
    };
    showConfirm = jasmine.createSpy('showConfirm').and.resolveTo('YES');
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    const store = (patch: object) => {
      if (storing) {
        settings.update((current) => ({ ...current, ...patch }));
      }
      return Promise.resolve(storing);
    };
    connected = jasmine.createSpy('connected').and.callFake(store);
    TestBed.configureTestingModule({
      providers: [
        { provide: CoffeeBluetoothDevicesService, useValue: bluetooth },
        { provide: SettingsStore, useValue: { settings } },
        { provide: SettingsCommands, useValue: { change: store, connected } },
        { provide: UIAlert, useValue: { showConfirm, showMessage } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        { provide: Platform, useValue: { is: () => false } },
      ],
    });
    pairs = TestBed.inject(SensorPairs);
  });

  function given(patch: Partial<ISettings>) {
    settings.update((current) => ({ ...current, ...patch }));
  }

  it('sets a thermometer that measures the pressure up as a pressure sensor too', async () => {
    await pairs.offerOther(TEMPERATURE, DEVICE, never);

    expect(showConfirm).toHaveBeenCalledOnceWith(
      'SENSOR_PAIR.PRESSURE',
      undefined,
      true,
      { name: 'Geisinger', other: '' },
    );
    expect(bluetooth.connectPickedDevice).toHaveBeenCalledOnceWith(
      PRESSURE,
      'GEISINGER',
      'G1',
      undefined,
      never,
    );
    expect(settings().pressure_id).toBe('G1');
    expect(connected.calls.mostRecent().args[1]).toEqual({
      kind: PRESSURE,
      type: 'GEISINGER',
      id: 'G1',
      name: 'G',
      platform: '',
    });
  });

  it('offers the temperature of a pressure sensor and takes no for an answer', async () => {
    showConfirm.and.resolveTo('NO');
    await pairs.offerOther(PRESSURE, DEVICE, never);

    expect(showConfirm.calls.mostRecent().args[0]).toBe(
      'SENSOR_PAIR.TEMPERATURE',
    );
    expect(bluetooth.connectPickedDevice).not.toHaveBeenCalled();
    expect(settings().temperature_id).toBe('');
  });

  it('does not ask for another kind, a device that cannot, one used as both or after a cancel', async () => {
    await pairs.offerOther(SCALE, DEVICE, never);
    await pairs.offerOther(PRESSURE, DEVICE, AbortSignal.abort());
    bluetooth.canAlsoBe.and.resolveTo(false);
    await pairs.offerOther(PRESSURE, DEVICE, never);
    bluetooth.canAlsoBe.and.resolveTo(true);
    given({ temperature_id: 'g1' });
    await pairs.offerOther(PRESSURE, DEVICE, never);

    expect(showConfirm).not.toHaveBeenCalled();
  });

  it('names the device it replaces, and brings it back when connecting fails', async () => {
    given({ pressure_id: 'P1', pressure_type: 'PRS' as never });
    bluetooth.connectPickedDevice.and.resolveTo('failed');
    await pairs.offerOther(TEMPERATURE, DEVICE, never);

    const [question, , , params] = showConfirm.calls.mostRecent().args as [
      string,
      unknown,
      unknown,
      { other: string },
    ];
    expect(question).toBe('SENSOR_PAIR.PRESSURE_INSTEAD');
    expect(params.other).toBe('PRS');
    expect(bluetooth.disconnectPressureDevice.calls.allArgs()).toEqual([
      ['P1', false],
      ['G1', false],
    ]);
    expect(settings().pressure_id).toBe('P1');
    expect(settings().pressure_type).toBe('PRS' as never);
    // Without an end to its connecting: it may be switched off.
    expect(bluetooth.autoConnectPressureDevice).toHaveBeenCalledOnceWith(
      'PRS',
      'P1',
    );
    expect(showMessage).toHaveBeenCalledTimes(1);
  });

  it('keeps the device in use when it cannot be stored as forgotten', async () => {
    given({ temperature_id: 'T1', temperature_type: 'ETI' as never });
    storing = false;

    expect(await pairs.useAsThermometer(DEVICE, never)).toBe('no-pressure');
    expect(bluetooth.disconnectTemperatureDevice).not.toHaveBeenCalled();
    expect(bluetooth.connectPickedDevice).not.toHaveBeenCalled();
  });

  it('sets a device without a pressure sensor up as a thermometer unasked', async () => {
    expect(await pairs.useAsThermometer(DEVICE, never)).toBe(
      'thermometer-set-up',
    );
    expect(showConfirm).not.toHaveBeenCalled();
    expect(settings().temperature_id).toBe('G1');
    expect(settings().pressure_id).toBe('');

    expect(await pairs.useAsThermometer(DEVICE, never)).toBe(
      'thermometer-already',
    );
    expect(bluetooth.connectPickedDevice).toHaveBeenCalledTimes(1);
  });

  it('asks before it replaces another thermometer', async () => {
    given({ temperature_id: 'T1', temperature_type: 'ETI' as never });
    showConfirm.and.resolveTo('NO');
    expect(await pairs.useAsThermometer(DEVICE, never)).toBe('no-pressure');
    expect(settings().temperature_id).toBe('T1');

    showConfirm.and.resolveTo('YES');
    expect(await pairs.useAsThermometer(DEVICE, never)).toBe(
      'thermometer-set-up',
    );
    expect(settings().temperature_id).toBe('G1');
  });

  it('says so when the thermometer cannot be set up, and brings the old one back', async () => {
    given({ temperature_id: 'T1', temperature_type: 'ETI' as never });
    bluetooth.connectPickedDevice.and.resolveTo('timeout');

    expect(await pairs.useAsThermometer(DEVICE, never)).toBe('no-pressure');
    expect(showMessage.calls.mostRecent().args[0]).toBe(
      'SENSOR_PAIR.TEMPERATURE_FAILED',
    );
    expect(settings().temperature_id).toBe('T1');
    expect(bluetooth.autoConnectTemperatureDevice).toHaveBeenCalledOnceWith(
      'ETI',
      'T1',
    );
  });

  it('does not call it set up when it could not be stored', async () => {
    connected.and.resolveTo(false);

    expect(await pairs.useAsThermometer(DEVICE, never)).toBe('no-pressure');
    expect(bluetooth.disconnectTemperatureDevice).toHaveBeenCalledOnceWith(
      'G1',
      false,
    );
  });

  it('asks a device that did not answer again as long as the user wants to', async () => {
    bluetooth.canAlsoBe.and.returnValues(
      Promise.resolve('model-unread'),
      Promise.resolve(true),
    );
    await pairs.offerOther(TEMPERATURE, DEVICE, never);
    expect(showConfirm.calls.allArgs().map(([key]) => key as string)).toEqual([
      'SENSOR_PAIR.MODEL_UNREAD',
      'SENSOR_PAIR.PRESSURE',
    ]);

    given({ pressure_id: '' });
    showConfirm.calls.reset();
    showConfirm.and.resolveTo('NO');
    bluetooth.canAlsoBe.and.resolveTo('model-unread');
    await pairs.offerOther(TEMPERATURE, DEVICE, never);
    expect(showConfirm).toHaveBeenCalledTimes(1);
  });

  it('stores nothing when it is cancelled while connecting', async () => {
    const pairing = new AbortController();
    bluetooth.connectPickedDevice.and.callFake(() => {
      pairing.abort();
      return Promise.resolve('connected');
    });

    expect(await pairs.useAsThermometer(DEVICE, pairing.signal)).toBe(
      'no-pressure',
    );
    expect(connected).not.toHaveBeenCalled();
    expect(showMessage).not.toHaveBeenCalled();
    expect(bluetooth.disconnectTemperatureDevice).toHaveBeenCalledOnceWith(
      'G1',
      false,
    );
  });

  it('leaves a device alone that was chosen while it was still connecting', async () => {
    given({ pressure_id: 'P1', pressure_type: 'PRS' as never });
    bluetooth.connectPickedDevice.and.callFake(() => {
      given({ pressure_id: 'P2' });
      return Promise.resolve('failed');
    });
    await pairs.offerOther(TEMPERATURE, DEVICE, never);

    expect(settings().pressure_id).toBe('P2');
    expect(bluetooth.disconnectById).toHaveBeenCalledOnceWith('G1', PRESSURE);
    expect(bluetooth.disconnectPressureDevice).toHaveBeenCalledOnceWith(
      'P1',
      false,
    );
    expect(bluetooth.autoConnectPressureDevice).not.toHaveBeenCalled();
  });
});
