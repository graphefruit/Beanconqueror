import { makeDevice } from '../../../classes/devices';
import type { PeripheralData } from '../../../classes/devices/ble.types';
import { BluetoothTypes, ScaleType } from '../../../classes/devices/types';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import type { IKnownBluetoothDevice } from '../../../interfaces/settings/iKnownBluetoothDevice';
import { FakeBle, settle } from '../../../test-utils/fake-ble';
import {
  devicesOfBrew,
  NOTHING_CONNECTED,
  type ConnectedDevices,
  type DeviceSettings,
} from '../devices-of-brew-rules';

const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;

function known(
  kind: IKnownBluetoothDevice['kind'],
  id: string,
  type: string,
  label = '',
): IKnownBluetoothDevice {
  return {
    kind,
    id,
    type,
    name: `BT_${id}`,
    label,
    last_connected: 0,
    platform: '',
  };
}

const THEMIS = known(BluetoothTypes.SCALE, 'themis', ScaleType.BOKOOSCALE);
const LUNAR = known(BluetoothTypes.SCALE, 'lunar', ScaleType.LUNAR, 'Lunar');

function settings(changes: Partial<DeviceSettings> = {}): DeviceSettings {
  return {
    scale_id: '',
    scale_type: null,
    pressure_id: '',
    pressure_type: null,
    temperature_id: '',
    temperature_type: null,
    refractometer_id: '',
    refractometer_type: null,
    bluetooth_scale_stay_connected: false,
    bluetooth_command_delay: 0,
    bluetooth_scale_acaia_connection_mode: '',
    acaia_heartbeat_command_delay: 0,
    known_bluetooth_devices: [],
    ...changes,
  } as DeviceSettings;
}

const ONE_SCALE = settings({
  scale_id: 'themis',
  scale_type: ScaleType.BOKOOSCALE,
  known_bluetooth_devices: [THEMIS],
});
const TWO_SCALES = settings({
  scale_id: 'themis',
  scale_type: ScaleType.BOKOOSCALE,
  known_bluetooth_devices: [THEMIS, LUNAR],
  scale_setups: [
    { id: 'themis', role: 'filter' },
    { id: 'lunar', role: 'espresso' },
  ],
});

const FOUND: PeripheralData = {
  id: 'mine',
  name: '',
  rssi: -50,
  advertising: new ArrayBuffer(0),
  // Without this one an Acaia scale refuses to be made.
  characteristics: [
    { service: '1820', characteristic: '2A80', properties: [] },
  ],
};

const scale = (id: string, supportsTaring = true) => ({
  device_id: id,
  device_name: `BT_${id}`,
  supportsTaring,
});

function connected(changes: Partial<ConnectedDevices>): ConnectedDevices {
  return { ...NOTHING_CONNECTED, ...changes };
}

describe('the devices that are set up for a brew', () => {
  it('are none where nothing was ever connected', () => {
    expect(devicesOfBrew(settings(), ESPRESSO, NOTHING_CONNECTED)).toEqual({
      devices: {},
      canTare: false,
    });
  });

  it('are those of the settings by the names of the user, connected or not', () => {
    const inUse = settings({
      ...ONE_SCALE,
      pressure_id: 'prs',
      temperature_id: 'eti',
      refractometer_id: 'r2',
      known_bluetooth_devices: [
        THEMIS,
        known(BluetoothTypes.PRESSURE, 'prs', 'PRS', 'Pressure at the group'),
        known(BluetoothTypes.TEMPERATURE, 'eti', 'ETI'),
        known(BluetoothTypes.TDS, 'r2', 'R2'),
      ],
    });

    expect(
      devicesOfBrew(
        inUse,
        ESPRESSO,
        connected({
          scale: { ...scale('themis'), battery: 80 },
          thermometer: {},
          refractometer: { battery: 40 },
        }),
      ).devices,
    ).toEqual({
      scale: { name: 'BT_themis', connected: true, battery: 80 },
      pressureSensor: { name: 'Pressure at the group', connected: false },
      thermometer: { name: 'BT_eti', connected: true },
      refractometer: { name: 'BT_r2', connected: true, battery: 40 },
    });
  });

  it('are also those that have just connected, before the settings know them', () => {
    expect(
      devicesOfBrew(
        settings(),
        ESPRESSO,
        connected({
          scale: scale('themis'),
          pressureSensor: { device_name: 'BT_prs' },
        }),
      ).devices,
    ).toEqual({
      scale: { name: 'BT_themis', connected: true },
      pressureSensor: { name: 'BT_prs', connected: true },
    });
  });

  it('are of two scales the one of the method, with the name of the other and how the search stands', () => {
    const search = { id: 'lunar', state: 'searching' } as const;

    expect(devicesOfBrew(TWO_SCALES, ESPRESSO, connected({ search }))).toEqual({
      devices: { scale: { name: 'Lunar', connected: false } },
      scaleSearch: 'searching',
      otherScale: 'BT_themis',
      canTare: true,
    });
    expect(
      devicesOfBrew(TWO_SCALES, POUR_OVER, NOTHING_CONNECTED).devices.scale
        ?.name,
    ).toBe('BT_themis');
  });

  it('are of two scales the one that somebody has taken for this brew', () => {
    const { devices, otherScale } = devicesOfBrew(
      TWO_SCALES,
      ESPRESSO,
      connected({
        scale: scale('themis'),
        search: { id: 'themis', state: 'connected' },
      }),
    );

    expect(devices.scale).toEqual({ name: 'BT_themis', connected: true });
    expect(otherScale).toBe('Lunar');
  });

  it('have no search where there is only one scale, as that stays connected', () => {
    const { scaleSearch, otherScale } = devicesOfBrew(
      ONE_SCALE,
      ESPRESSO,
      connected({ search: { id: 'themis', state: 'not-found' } }),
    );

    expect([scaleSearch, otherScale]).toEqual([undefined, undefined]);
  });
});

describe('a scale that can be set to zero', () => {
  const canTare = (type: ScaleType, at: Partial<ConnectedDevices> = {}) =>
    devicesOfBrew(
      settings({
        scale_id: 'mine',
        scale_type: type,
        known_bluetooth_devices: [known(BluetoothTypes.SCALE, 'mine', type)],
      }),
      ESPRESSO,
      connected(at),
    ).canTare;

  it('says so by its kind as long as it is away', () => {
    expect(canTare(ScaleType.LUNAR)).toBeTrue();
    expect(canTare(ScaleType.SMARTCHEF)).toBeFalse();
    expect(canTare(ScaleType.DIYRUSTCOFFEESCALE)).toBeFalse();
  });

  it('is known by its kind for every scale that the app can connect', async () => {
    // They begin to connect as they are made.
    jasmine.clock().install();
    const ble = new FakeBle();
    ble.install();
    for (const type of Object.values(ScaleType)) {
      const made = makeDevice(type, FOUND);
      expect(canTare(type)).withContext(type).toBe(made?.supportsTaring);
    }
    await settle();
    ble.uninstall();
    jasmine.clock().uninstall();
  });

  it('says so itself once it is connected', () => {
    expect(
      canTare(ScaleType.LUNAR, { scale: scale('mine', false) }),
    ).toBeFalse();
    expect(canTare(ScaleType.SMARTCHEF, { scale: scale('mine') })).toBeTrue();
  });
});
